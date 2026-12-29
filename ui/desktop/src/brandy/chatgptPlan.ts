/**
 * Lets the agents work on the ChatGPT plan of the user. The engine talks to this as if it were any
 * service. OpenAI wants a request for a plan in a slightly different form and can search the web
 * itself, which the engine doesn't know.
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import type { WebSearch } from './api';
import { API, Refused, type ChatGptAccount } from './chatgptAccount';
import type { ChatGptUse } from './chatgptUse';
import { leaner } from './leaner';
import { read, refuse, reply, whileListening, type Fetch } from './localServer';
import { introduceService } from './localService';
import type { OtherSkills } from './otherSkills';
import { markForOpenAi } from './reuse';
import { bringLater } from './toolsLater';
import { isSearchOff } from './webSearch';

export const CHATGPT = 'chatgpt_plan';
const PLACE = '/chatgpt/v1';
const GROUP = 'app';
/** ChatGPT looks things up itself, so it gets no second way to do the same. */
const OWN_SEARCH = /(^|__)search_(web|news)$/;
const NOT_FOR_PLANS = [
  'background',
  'conversation',
  'max_output_tokens',
  'max_tool_calls',
  'metadata',
  'moderation',
  'multi_agent',
  'previous_response_id',
  'prompt',
  'prompt_cache_retention',
  'safety_identifier',
  'temperature',
  'top_logprobs',
  'top_p',
  'truncation',
  'user',
];

type Json = Record<string, unknown>;

interface Form {
  /** Newer models read what they can do from the conversation. */
  toolsInside: boolean;
  search: boolean;
  /** Marks what is the same in every thread, so that OpenAI doesn't count it in full each time. */
  marks: boolean;
  /** Tools that only some jobs need come in when one does. */
  later: boolean;
  /** Without its earlier thoughts, a chat no longer begins like the one OpenAI has read before. */
  recall: boolean;
}

const NEWEST: Form = { toolsInside: false, search: true, marks: true, later: true, recall: true };

/** Which chat asks, in names that mean nothing outside of this computer. */
interface Asker {
  app: string;
  thread: string;
  /** OpenAI's name for its answer before this one. */
  last?: string;
  /** The user can turn web search off. */
  searches: boolean;
}

interface Source {
  title: string;
  url: string;
}

export function forPlan(request: Json, form: Form, { app, last, searches: may }: Asker): Json {
  const { toolsInside, search, marks, later, recall } = form;
  const all = (request.tools ?? []) as Json[];
  // The engine also asks for small things, such as a name for a chat, and those bring no tools.
  const searches = search && may && all.length > 0;
  const wanted = searches ? all.filter(({ name }) => !OWN_SEARCH.test(String(name))) : all;
  const items = request.input as Json[];
  const placed = later
    ? bringLater(wanted, items)
    : { tools: wanted, later: new Set<string>(), input: items };
  const { tools } = placed;
  const group = {
    type: 'namespace',
    name: GROUP,
    description: 'What you can do in this app.',
    tools,
  };
  const input = placed.input.map((item) => {
    if (item.type === 'function_call') {
      return placed.later.has(String(item.name)) ? item : { ...item, namespace: GROUP };
    }
    if (item.role !== 'system') return item;
    const content = item.content as Json[];
    return {
      ...item,
      role: 'developer',
      content: marks ? content.flatMap(markForOpenAi) : content,
    };
  });
  const inside = toolsInside && tools.length > 0;
  return {
    ...Object.fromEntries(Object.entries(request).filter(([key]) => !NOT_FOR_PLANS.includes(key))),
    input: inside
      ? [{ type: 'additional_tools', role: 'developer', tools: [group] }, ...input]
      : input,
    tools: [
      ...(tools.length > 0 && !inside ? [group] : []),
      ...(searches ? [{ type: 'web_search' }] : []),
    ],
    // One for all threads, because OpenAI counts what it knows for each of these by itself.
    prompt_cache_key: app,
    ...(marks && last && { prompt_cache_options: { comparison_response_id: last } }),
    ...(recall && { reasoning: { ...(request.reasoning as Json), context: 'all_turns' } }),
    store: false,
    stream: true,
  };
}

const isSearch = (item: unknown) => (item as Json | undefined)?.type === 'web_search_call';

const plainAddress = (url: string) =>
  url.replace(/([?&])utm_source=(openai|chatgpt\.com)(&|$)/, (_all, before, _who, after) =>
    after ? before : ''
  );

export function searchOf(item: Json): Omit<WebSearch, 'session'> {
  const action = (item.action ?? {}) as { query?: string; queries?: string[]; url?: string };
  return {
    id: String(item.id),
    words: action.query || action.queries?.[0] || '',
    page: action.url ?? '',
    done: item.status === 'completed' || item.status === 'failed',
  };
}

/** OpenAI's own marks for a source, such as "cite turn3view0" between signs that no font has. */
const MARKS = /[ \t]?\ue200[^\ue201"]*\ue201/g;
const LONGEST_MARK = 300;

/** Takes the marks out of a text that comes in pieces, also when one is cut in two. */
export class Unmarked {
  private held = '';

  add(piece: string): string {
    const text = (this.held + piece).replace(MARKS, '');
    const open = text.search(/[ \t]?\ue200/);
    const cut = open >= 0 && text.length - open < LONGEST_MARK ? open : text.length;
    this.held = text.slice(cut);
    return text.slice(0, cut);
  }
}

/** Takes out what the engine can't read, and puts the sources under an answer that lacks them. */
export class Answer {
  private text = '';
  private readonly sources: Source[] = [];
  private readonly unmarked = new Unmarked();
  /** Where its text is. A step that only calls a tool has none. */
  private place: Json | null = null;

  constructor(private readonly onSearch: (search: Omit<WebSearch, 'session'>) => void) {}

  /** The events for the engine in place of this one. */
  take(raw: Json): Json[] {
    const type = String(raw.type);
    const isPiece = type === 'response.output_text.delta';
    const event: Json = isPiece
      ? { ...raw, delta: this.unmarked.add(String(raw.delta ?? '')) }
      : JSON.parse(JSON.stringify(raw).replace(MARKS, ''));
    if (type.startsWith('response.web_search_call')) return [];
    if (type === 'response.output_item.added' || type === 'response.output_item.done') {
      if (!isSearch(event.item)) return [event];
      this.onSearch({
        ...searchOf(event.item as Json),
        done: type === 'response.output_item.done',
      });
      return [];
    }
    if (isPiece) {
      this.text += event.delta;
      this.place = {
        item_id: event.item_id,
        output_index: event.output_index,
        content_index: event.content_index,
      };
      if (!event.delta && raw.delta) return [];
    }
    if (type === 'response.output_text.annotation.added') {
      this.note(event.annotation as Json);
      return [];
    }
    if (type === 'response.completed' || type === 'response.incomplete') {
      const response = event.response as Json;
      const output = (response.output ?? []) as Json[];
      output
        .flatMap((item) => (item.content ?? []) as Json[])
        .forEach((part) => ((part.annotations ?? []) as Json[]).forEach((a) => this.note(a)));
      const whole = {
        ...event,
        response: { ...response, output: output.filter((item) => !isSearch(item)) },
      };
      return [...this.missingSources(event.sequence_number), whole];
    }
    return [event];
  }

  private note({ type, url, title }: Json): void {
    if (type !== 'url_citation' || typeof url !== 'string' || !/^https?:/.test(url)) return;
    const address = plainAddress(url);
    if (this.sources.some((source) => source.url === address)) return;
    this.sources.push({ url: address, title: String(title || new URL(url).hostname) });
  }

  private missingSources(number: unknown): Json[] {
    const missing = this.sources.filter(({ url }) => !this.text.includes(url));
    if (!this.place || missing.length === 0) return [];
    const list = missing.map(
      ({ title, url }) => `- [${title.replace(/[[\]\n]/g, ' ').trim()}](${url})`
    );
    const delta = `\n\n${missing.length < this.sources.length ? 'More sources' : 'Sources'}:\n${list.join('\n')}`;
    return [{ type: 'response.output_text.delta', sequence_number: number, ...this.place, delta }];
  }
}

const CODE = /subscription_sharing_(\w+)/;
/** Nothing of an answer is there yet after these. */
const BEGINS = new Set(['response.created', 'response.in_progress', 'response.queued']);

interface Counted {
  id?: string;
  usage?: {
    input_tokens?: number;
    input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    output_tokens?: number;
  };
  prompt_cache_diagnostics?: { type: string; reason?: string } | null;
}

export class ChatGptPlan {
  private readonly key = crypto.randomBytes(24).toString('base64url');
  private readonly forms = new Map<string, Form>();
  private readonly lastAnswers = new Map<string, string>();
  private configDir = '';

  constructor(
    private readonly account: ChatGptAccount,
    private readonly otherSkills: OtherSkills,
    private readonly fetchUrl: Fetch,
    private readonly use: ChatGptUse,
    private readonly onSearch: (search: WebSearch) => void
  ) {}

  /** Always there, because the engine doesn't notice a sign-in while it runs. */
  introduce(configDir: string, port: number): Record<string, string> {
    this.configDir = configDir;
    introduceService(configDir, {
      name: CHATGPT,
      display_name: 'ChatGPT plan',
      description: 'The ChatGPT plan you already pay for',
      api_key_env: 'BRANDY_CHATGPT_KEY',
      base_url: `http://127.0.0.1:${port}${PLACE}/responses`,
      // Which of these models think, and how hard they can.
      catalog_provider_id: 'openai',
      timeout_seconds: 1800,
    });
    return { BRANDY_CHATGPT_KEY: this.key };
  }

  handles = (url: string) => url.startsWith(`${PLACE}/`);

  async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.headers.authorization !== `Bearer ${this.key}`) return refuse(res, 401, 'Not allowed');
    if (req.url === `${PLACE}/models`) return this.models(res);
    if (req.url !== `${PLACE}/responses`) return refuse(res, 404, 'Not found');
    try {
      await this.respond(req, res);
    } catch (error) {
      if (error instanceof Refused) return refuse(res, 401, `Sign in again (ChatGPT: ended)`);
      // The engine then says what it says when a service can't be reached.
      res.destroy();
    }
  }

  private models(res: ServerResponse): void {
    const { models, step } = this.account.state();
    if (step !== 'in') return refuse(res, 401, 'Not signed in (ChatGPT: ended)');
    const data = models.map(({ id, room }) => ({ id, object: 'model', meta: { n_ctx: room } }));
    reply(res, 200, { object: 'list', data });
  }

  private async respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const signal = whileListening(res);
    const session = String(req.headers['agent-session-id'] ?? '');
    const text = leaner(await this.otherSkills.leaveOut((await read(req)).toString('utf8')));
    const request = JSON.parse(text) as Json;
    const answer = await this.ask(request, session, signal);
    this.use.look(answer.headers);
    if (!answer.ok) return this.sayWhy(answer.status, await answer.text(), res);
    const events = new Answer((search) => this.onSearch({ session, ...search }));
    const begun: Json[] = [];
    const send = (event: Json) => {
      if (!res.headersSent) {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      }
      for (const next of [...begun.splice(0), event]) {
        res.write(`event: ${String(next.type)}\ndata: ${JSON.stringify(next)}\n\n`);
      }
    };
    const body = Readable.fromWeb(answer.body as ReadableStream);
    const lines = readline.createInterface({ input: body, crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      const event = JSON.parse(data) as Json;
      if (!res.headersSent && BEGINS.has(String(event.type))) {
        begun.push(event);
        continue;
      }
      // OpenAI may only look at the limit after it began. The engine should hear it all the same.
      if (!res.headersSent && event.type === 'response.failed' && CODE.test(data)) {
        body.destroy();
        return this.sayWhy(429, JSON.stringify(event.response), res);
      }
      if (event.type === 'response.completed' || event.type === 'response.incomplete') {
        this.count(event.response as Counted, session, String(request.model));
      }
      events.take(event).forEach(send);
    }
    res.end();
  }

  private count(
    { id, usage, prompt_cache_diagnostics: about }: Counted,
    thread: string,
    model: string
  ) {
    if (id) this.lastAnswers.set(thread, id);
    const { cached_tokens = 0, cache_write_tokens = 0 } = usage?.input_tokens_details ?? {};
    this.use.note({
      thread,
      model,
      read: usage?.input_tokens ?? 0,
      known: cached_tokens,
      kept: cache_write_tokens,
      wrote: usage?.output_tokens ?? 0,
      ...(about && { why: [about.type, about.reason].filter(Boolean).join(': ') }),
    });
  }

  private async ask(
    request: Json,
    session: string,
    signal: globalThis.AbortSignal
  ): Promise<Response> {
    const model = String(request.model);
    const asker = {
      app: this.account.nameFor(''),
      thread: this.account.nameFor(session),
      last: this.lastAnswers.get(session),
      searches: !isSearchOff(this.configDir),
    };
    const send = async (form: Form, renew = false) =>
      this.fetchUrl(`${API}/responses`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.account.pass(renew)}`,
          'content-type': 'application/json',
          accept: 'text/event-stream',
          // Brings a chat back to the machine that has read its beginning.
          'session-id': asker.app,
          'thread-id': asker.thread,
          'x-client-request-id': asker.thread,
        },
        body: JSON.stringify(forPlan(request, form, asker)),
        signal,
      });
    let form = this.forms.get(model) ?? NEWEST;
    let answer = await send(form);
    if (answer.status === 401) answer = await send(form, true);
    // Models differ in what they take, and only an answer tells.
    while (answer.status === 400) {
      const simpler = without(form, await answer.clone().text());
      if (!simpler) break;
      form = simpler;
      answer = await send(form);
      if (answer.ok) this.forms.set(model, form);
    }
    return answer;
  }

  /** In the form that the engine reads, with a mark for what the app has better words for. */
  private sayWhy(status: number, text: string, res: ServerResponse): void {
    const code = CODE.exec(text)?.[1];
    if (!code && /"error":\s*\{/.test(text)) return reply(res, status, JSON.parse(text));
    const said = messageIn(text) || `ChatGPT answered with ${status}`;
    // With any other number the engine would try again a few times, which changes nothing here.
    const final = code && code !== 'user_unavailable' && code !== 'usage_unavailable';
    refuse(res, final ? 401 : status, code ? `${said} (ChatGPT: ${code})` : said);
  }
}

/** The form without the first thing in it that this answer complains about. */
function without(form: Form, why: string): Form | null {
  if (form.marks && /prompt_cache/.test(why)) return { ...form, marks: false };
  if (form.recall && /reasoning\.context|all_turns/.test(why)) return { ...form, recall: false };
  if (form.search && /web_search/.test(why)) return { ...form, search: false };
  if (!form.toolsInside && /unsupported_capability/.test(why) && /tool/.test(why)) {
    return { ...form, toolsInside: true };
  }
  if (form.later && /tool|namespace/.test(why)) return { ...form, later: false };
  return null;
}

function messageIn(text: string): string {
  try {
    const { detail, error } = JSON.parse(text) as { detail?: unknown; error?: unknown };
    const about = (error ?? detail) as string | { message?: string } | undefined;
    return typeof about === 'string' ? about : (about?.message ?? '');
  } catch {
    return '';
  }
}
