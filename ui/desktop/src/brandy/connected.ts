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

interface Message {
  id?: number | string;
  method?: string;
  params?: { protocolVersion?: string };
  result?: { instructions?: string };
}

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
      if (asked.method !== 'initialize' || !answer.ok) return await passOn(answer, res);
      await this.introduce(answer, res);
    } catch {
      res.destroy();
    }
  }

  /** A tool's page about itself would come along with every request, so one sentence is enough. */
  private async introduce(answer: Response, res: ServerResponse): Promise<void> {
    const message = await firstAnswer(answer);
    if (!message) return void res.destroy();
    const { result } = message;
    if (result?.instructions) result.instructions = firstSentence(result.instructions);
    const session = answer.headers.get('mcp-session-id');
    reply(res, 200, message, session ? { 'mcp-session-id': session } : {});
  }
}
