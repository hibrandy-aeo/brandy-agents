/**
 * The way to the user's connected tools, such as Notion, for agents on a plan. The engine signs in
 * to these tools and keeps the keys to itself, so the program of a plan would stand before a closed
 * door. It asks here instead, and never sees a key.
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { headersOf, passOn, read, refuse, reply, whileListening, type Fetch } from './localServer';
import type { SignIns } from './signIns';

const PLACE = '/connected/';
const ABOUT = 200;

/** A service with more tools than this shows only this one until a job needs it. */
const FEW = 5;
export const OPEN = 'open_tools';
const NAMED = 1500;
const METHOD_NOT_FOUND = -32601;

interface Message {
  id?: number | string;
  method?: string;
  params?: { protocolVersion?: string; name?: string };
  result?: {
    instructions?: string;
    capabilities?: { tools?: object };
    tools?: { name: string }[];
    nextCursor?: string;
  };
}

const opener = (service: string, tools: { name: string }[]) => {
  const names = tools.map(({ name }) => name).join(', ');
  return {
    name: OPEN,
    description: `Turns on the tools of ${service} in this chat. Call it once when the job needs ${service}. Its tools: ${names.length > NAMED ? `${names.slice(0, NAMED)}…` : names}`,
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  };
};

const signInAgain = (name: string) =>
  `The user is not signed in to ${name}. When a job needs it, tell them to sign in again under Plugins in this app.`;

/** Speaks for a tool that lets nobody in, so that the agent can tell the user what to do. */
function answerFor(name: string, { id, method, params }: Message): Record<string, unknown> {
  const said = { jsonrpc: '2.0', id };
  if (method === 'initialize') {
    const result = {
      protocolVersion: params?.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name, version: '1' },
      instructions: signInAgain(name),
    };
    return { ...said, result };
  }
  if (method === 'tools/list') return { ...said, result: { tools: [] } };
  return { ...said, error: { code: -32001, message: signInAgain(name) } };
}

/** The agent hears of the new tools before it hears that they are there, so it can use them right away. */
function open(res: ServerResponse, name: string, id: Message['id']): void {
  const text = `The tools of ${name} are on now. Find the ones you need with ToolSearch.`;
  const said = [
    { method: 'notifications/tools/list_changed' },
    { id, result: { content: [{ type: 'text', text }] } },
  ];
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.end(
    said
      .map((one) => `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', ...one })}\n\n`)
      .join('')
  );
}

const parsed = (text: string): Message | undefined => {
  try {
    return JSON.parse(text) as Message;
  } catch {
    return undefined;
  }
};

/** Comes as plain JSON or as a stream that may stay open after the answer. */
async function firstAnswer(answer: Response): Promise<Message | undefined> {
  let text = '';
  const decoder = new TextDecoder();
  for await (const piece of answer.body as unknown as AsyncIterable<Uint8Array>) {
    text += decoder.decode(piece, { stream: true });
    const lines = text.match(/^data: ?.*(?=\r?\n)/gm)?.map((line) => line.slice(5)) ?? [text];
    const found = lines.map(parsed).find((message) => message?.id !== undefined);
    if (found) return found;
  }
  return undefined;
}

const firstSentence = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return (/^.{10,}?[.!?](?=\s|$)/.exec(line)?.[0] ?? line).slice(0, ABOUT);
};

export class ConnectedTools {
  private readonly key = crypto.randomBytes(24).toString('base64url');
  /** The services that a chat has asked for. */
  private readonly opened = new Set<string>();

  constructor(
    private readonly signIns: Pick<SignIns, 'keyOf' | 'addressOf'>,
    private readonly fetchUrl: Fetch
  ) {}

  env(port: number): Record<string, string> {
    return {
      BRANDY_TOOLS_SERVICES_URL: `http://127.0.0.1:${port}${PLACE}`,
      BRANDY_TOOLS_SERVICES_KEY: this.key,
    };
  }

  handles = (url: string) => url.startsWith(PLACE);

  async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { authorization, ...headers } = headersOf(req);
    if (authorization !== `Bearer ${this.key}`) return refuse(res, 401, 'Not allowed');
    const here = new URL(req.url!, 'http://here');
    const name = decodeURIComponent(here.pathname.slice(PLACE.length));
    const address = here.searchParams.get('to')!;
    // Only a program that says which chat it is can hear that a list of tools has changed.
    const chat = here.searchParams.get('chat');
    const place = `${chat} ${name}`;
    const isKnown = this.signIns.addressOf(name) === address;
    const signal = whileListening(res);
    const body = await read(req);
    const send = (key?: string) =>
      this.fetchUrl(address, {
        method: req.method,
        headers: { ...headers, ...(key && { authorization: `Bearer ${key}` }) },
        body: body.length > 0 ? body : undefined,
        signal,
      });
    const asked = parsed(body.toString('utf8')) ?? {};
    // A newer way to say hello. What a tool says about itself there would get past us.
    if (asked.method === 'server/discover') {
      const error = { code: METHOD_NOT_FOUND, message: 'Method not found' };
      return reply(res, 200, { jsonrpc: '2.0', id: asked.id, error });
    }
    if (chat && asked.method === 'tools/call' && asked.params?.name === OPEN) {
      this.opened.add(place);
      return open(res, name, asked.id);
    }
    try {
      const key = isKnown ? await this.signIns.keyOf(name) : undefined;
      let answer = await send(key);
      if (answer.status === 401 && key) {
        const renewed = await this.signIns.keyOf(name, key);
        if (renewed) answer = await send(renewed);
      }
      if (answer.status === 401) {
        if (req.method !== 'POST') return refuse(res, 405, signInAgain(name));
        if (asked.id === undefined) return void res.writeHead(202).end();
        return reply(res, 200, answerFor(name, asked));
      }
      if (answer.ok && asked.method === 'initialize')
        return await this.introduce(answer, res, !!chat);
      if (answer.ok && asked.method === 'tools/list' && chat && !this.opened.has(place)) {
        return await this.hold(answer, res, name);
      }
      await passOn(answer, res);
    } catch {
      res.destroy();
    }
  }

  /** A tool's page about itself would come along with every request, so one sentence is enough. */
  private async introduce(answer: Response, res: ServerResponse, holds: boolean): Promise<void> {
    const message = await firstAnswer(answer);
    if (!message) return void res.destroy();
    const { result } = message;
    if (result?.instructions) result.instructions = firstSentence(result.instructions);
    if (holds && result?.capabilities?.tools) result.capabilities.tools = { listChanged: true };
    const session = answer.headers.get('mcp-session-id');
    reply(res, 200, message, session ? { 'mcp-session-id': session } : {});
  }

  /** The names of all its tools would come along with every request, also of chats that never need it. */
  private async hold(answer: Response, res: ServerResponse, name: string): Promise<void> {
    const message = await firstAnswer(answer);
    if (!message) return void res.destroy();
    const { tools = [], nextCursor } = message.result ?? {};
    const isMuch = tools.length > FEW || !!nextCursor;
    reply(res, 200, isMuch ? { ...message, result: { tools: [opener(name, tools)] } } : message);
  }
}
