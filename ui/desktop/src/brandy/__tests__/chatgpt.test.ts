import crypto from 'node:crypto';
import fs from 'node:fs';
import http, { type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { agentRecipe, type MarketingAgent } from '../../components/brandy/agents';
import type { WebSearch } from '../api';
import { ChatGptAccount } from '../chatgptAccount';
import { CHATGPT, ChatGptPlan } from '../chatgptPlan';
import { ChatGptUse } from '../chatgptUse';
import { read, reply, serve } from '../localServer';
import { OtherSkills } from '../otherSkills';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const LIST = '# Skills\n\nYou have these skills at your disposal.\n';

/** Plays OpenAI: its sign-in page, its keys and its models. */
let openai: http.Server;
let there: string;
let forms: Record<string, string>[];
let asked: { headers: IncomingHttpHeaders; body: Record<string, unknown> }[];
let answers: ((res: ServerResponse) => void)[];
let grants: Record<string, unknown>;
let visited: URL[];
let decide: (question: URLSearchParams) => Record<string, string>;

let root: string;
let ours: http.Server;
let port: number;
let account: ChatGptAccount;
let plan: ChatGptPlan;
let use: ChatGptUse;
let key: string;
let searches: WebSearch[];

const pack = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function identity(claims: Record<string, unknown>): string {
  const text = `${pack({ alg: 'RS256', kid: 'k1' })}.${pack({
    iss: 'https://auth.openai.com',
    sub: 'user-1',
    email: 'someone@example.com',
    exp: Date.now() / 1000 + 600,
    ...claims,
  })}`;
  return `${text}.${crypto.sign('sha256', Buffer.from(text), privateKey).toString('base64url')}`;
}

const stream =
  (...events: Record<string, unknown>[]) =>
  (res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    events.forEach((event) =>
      res.write(`event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
    );
    res.end();
  };
const refusal = (status: number, error: Record<string, unknown>) => (res: ServerResponse) =>
  reply(res, status, { error });
const done = { type: 'response.completed', sequence_number: 9, response: { id: 'r', output: [] } };

const fetchUrl = (url: string, init?: globalThis.RequestInit) =>
  fetch(url.replace(/^https:\/\/(auth|api)\.openai\.com/, there), init);

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-chatgpt-'));
  const skill = path.join(root, 'home', '.agents', 'skills', 'deploy');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: deploy\n---\n');
  forms = [];
  asked = [];
  answers = [];
  visited = [];
  searches = [];
  grants = {};
  decide = (question) => ({
    code: 'the-code',
    state: question.get('state')!,
    client_id: 'oaiapp_1',
  });
  openai = http.createServer(async (req, res) => {
    const body = (await read(req)).toString();
    if (req.url === '/.well-known/jwks.json') {
      return reply(res, 200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
    }
    if (req.url === '/.well-known/openid-configuration') {
      return reply(res, 200, { revocation_endpoint: 'https://auth.openai.com/revoke' });
    }
    if (req.url === '/revoke') {
      forms.push(Object.fromEntries(new URLSearchParams(body)));
      return void res.end();
    }
    if (req.url === '/api/accounts/oauth/token') {
      const form = Object.fromEntries(new URLSearchParams(body));
      forms.push(form);
      if (grants.error) return reply(res, 400, grants);
      const nonce = visited.at(-1)?.searchParams.get('nonce');
      return reply(res, 200, {
        access_token: `access-${forms.length}`,
        refresh_token: `refresh-${forms.length}`,
        id_token: identity({ aud: form.client_id, nonce }),
        expires_in: 3600,
        scope: 'openid chatgpt.tokens.use.direct',
        ...grants,
      });
    }
    if (req.url === '/v1/models') {
      return reply(res, 200, {
        models: [
          { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list' },
          { slug: 'secret', display_name: 'Secret', visibility: 'hide' },
        ],
      });
    }
    asked.push({ headers: req.headers, body: JSON.parse(body) });
    (answers.shift() ?? stream(done))(res);
  });
  await new Promise<void>((resolve) => openai.listen(0, '127.0.0.1', resolve));
  there = `http://127.0.0.1:${(openai.address() as AddressInfo).port}`;
  open();
  ({ server: ours, port } = await serve((req, res) => plan.answer(req, res)));
  key = plan.introduce(root, port).BRANDY_CHATGPT_KEY;
});
afterEach(() => {
  ours.close();
  openai.close();
  openai.closeAllConnections();
  fs.rmSync(root, { recursive: true, force: true });
});

function open() {
  account = new ChatGptAccount(
    root,
    fetchUrl,
    (page) => {
      const url = new URL(page);
      visited.push(url);
      const back = `${url.searchParams.get('redirect_uri')}?${new URLSearchParams(decide(url.searchParams))}`;
      void fetch(back);
    },
    () => {}
  );
  const skills = new OtherSkills(path.join(root, 'home'), [], root);
  use = new ChatGptUse(root);
  plan = new ChatGptPlan(account, skills, fetchUrl, use, (search) => searches.push(search));
}

const file = () => path.join(root, 'chatgpt-sign-in.json');
const ask = async (body: Record<string, unknown> = {}, withKey = key, session = 'job-1') => {
  const response = await fetch(`http://127.0.0.1:${port}/chatgpt/v1/responses`, {
    method: 'POST',
    headers: { authorization: `Bearer ${withKey}`, 'agent-session-id': session },
    body: JSON.stringify({ model: 'gpt-6.2-sol', input: [], ...body }),
  });
  const text = await response.text();
  const events = [...text.matchAll(/^data: (.*)$/gm)].map(([, data]) => JSON.parse(data));
  return { status: response.status, text, events };
};

it('signs in on OpenAI’s own page and keeps the sign-in on this computer', async () => {
  const state = await account.connect();
  expect(state).toEqual({
    step: 'in',
    email: 'someone@example.com',
    models: [{ id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol', room: 272_000 }],
    problem: null,
  });
  const question = visited[0].searchParams;
  expect(visited[0].href).toContain('https://auth.openai.com/api/accounts/authorize?');
  expect(question.get('client_id')).toBe('dynamic_agent_client');
  expect(question.get('agent_name_hint')).toBe('Brandy Agents');
  expect(question.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  expect(question.get('ext_agent_host_id')).toMatch(/^urn:uuid:/);
  expect(forms[0]).toMatchObject({
    client_id: 'oaiapp_1',
    code: 'the-code',
    redirect_uri: question.get('redirect_uri'),
    resource: 'https://api.openai.com/v1',
  });
  const proof = crypto.createHash('sha256').update(forms[0].code_verifier).digest('base64url');
  expect(proof).toBe(question.get('code_challenge'));
  if (process.platform !== 'win32') expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
  open();
  expect(account.state()).toMatchObject({ step: 'in', email: 'someone@example.com' });
});

it('signs in again as the same user, or as another one when asked', async () => {
  await account.connect();
  const host = visited[0].searchParams.get('ext_agent_host_id');
  expect(await account.signOut()).toBe(true);
  expect(forms.at(-1)).toMatchObject({ token: 'refresh-1', client_id: 'oaiapp_1' });
  expect(account.state().step).toBe('out');
  expect(fs.readFileSync(file(), 'utf8')).not.toMatch(/access-1|refresh-1/);
  await account.connect();
  expect(visited[1].searchParams.get('client_id')).toBe('oaiapp_1');
  expect(visited[1].searchParams.has('agent_name_hint')).toBe(false);
  expect(visited[1].searchParams.get('login_hint')).toBe('someone@example.com');
  await account.connect(true);
  expect(visited[2].searchParams.get('client_id')).toBe('dynamic_agent_client');
  expect(visited[2].searchParams.get('ext_agent_host_id')).toBe(host);
});

it.each([
  ['the user says no', () => ({ error: 'access_denied' }), {}, 'declined'],
  ['the plan may not be used', null, { scope: 'openid email' }, 'not-in-plan'],
  ['the answer was meant for another app', null, { id_token: 'forged' }, 'refused'],
  ['OpenAI gives no name for this app', () => ({ code: 'x' }), {}, 'refused'],
])('stays signed out when %s', async (_when, answer, given, problem) => {
  if (answer) {
    decide = (question) =>
      ({ state: question.get('state')!, ...answer() }) as Record<string, string>;
  }
  grants = given;
  expect(await account.connect()).toMatchObject({ step: 'out', problem });
});

it('does not take an identity that OpenAI did not sign', async () => {
  const [head, body] = identity({ aud: 'oaiapp_1' }).split('.');
  grants = { id_token: `${head}.${body}.${Buffer.from('nonsense').toString('base64url')}` };
  expect(await account.connect()).toMatchObject({ step: 'out', problem: 'refused' });
});

it('can be cancelled while the browser is open', async () => {
  decide = () => ({ state: 'not the one that was asked for' });
  const connecting = account.connect();
  await vi.waitFor(() => expect(visited).toHaveLength(1));
  expect(account.state().step).toBe('connecting');
  account.cancel();
  expect(await connecting).toMatchObject({ step: 'out', problem: null });
});

it('gets one new pass for all requests when the old one runs out', async () => {
  grants = { expires_in: 1 };
  await account.connect();
  grants = {};
  const before = forms.length;
  const passes = await Promise.all([account.pass(), account.pass(), account.pass()]);
  expect(new Set(passes).size).toBe(1);
  expect(forms).toHaveLength(before + 1);
  expect(forms.at(-1)).toMatchObject({ grant_type: 'refresh_token', client_id: 'oaiapp_1' });
  await expect(account.pass()).resolves.toBe(passes[0]);
});

it('asks for a new sign-in when the old one has ended', async () => {
  grants = { expires_in: 1 };
  await account.connect();
  grants = { error: 'invalid_grant' };
  expect(await ask()).toMatchObject({
    status: 401,
    text: expect.stringContaining('ChatGPT: ended'),
  });
  expect(account.state()).toMatchObject({ step: 'out', problem: 'ended' });
  grants = {};
  await account.connect();
  expect(visited.at(-1)!.searchParams.get('client_id')).toBe('oaiapp_1');
});

it('only answers the engine of this app', async () => {
  await account.connect();
  expect((await ask({}, 'guess')).status).toBe(401);
  expect(asked).toHaveLength(0);
});

it('tells the engine which models there are and how much they take in', async () => {
  await account.connect();
  const models = await fetch(`http://127.0.0.1:${port}/chatgpt/v1/models`, {
    headers: { authorization: `Bearer ${key}` },
  });
  expect((await models.json()).data).toEqual([
    { id: 'gpt-6.2-sol', object: 'model', meta: { n_ctx: 272_000 } },
  ]);
  const service = JSON.parse(
    fs.readFileSync(path.join(root, 'custom_providers', `${CHATGPT}.json`), 'utf8')
  );
  expect(service.base_url).toBe(`http://127.0.0.1:${port}/chatgpt/v1/responses`);
});

const tool = (name: string) => ({ type: 'function', name, parameters: {}, strict: false });

it('puts a request in the form for a plan, with web search and without other tools’ skills', async () => {
  await account.connect();
  await ask({
    temperature: 0.5,
    max_output_tokens: 99,
    reasoning: { effort: 'low' },
    tools: [tool('marketing__read_page'), tool('search__search_web')],
    input: [
      {
        type: 'message',
        role: 'system',
        content: [{ type: 'input_text', text: `${LIST}\n- deploy: Ships it.\n- plan: Plans.` }],
      },
      { type: 'function_call', call_id: 'c1', name: 'marketing__read_page', arguments: '{}' },
    ],
  });
  expect(asked[0].headers.authorization).toBe('Bearer access-1');
  expect(asked[0].body).toEqual({
    model: 'gpt-6.2-sol',
    store: false,
    stream: true,
    prompt_cache_key: expect.any(String),
    reasoning: { effort: 'low', context: 'all_turns' },
    tools: [
      {
        type: 'namespace',
        name: 'app',
        description: 'What you can do in this app.',
        tools: [tool('marketing__read_page')],
      },
      { type: 'web_search' },
    ],
    input: [
      {
        type: 'message',
        role: 'developer',
        content: [
          {
            type: 'input_text',
            text: `${LIST}\n- plan: Plans.`,
            prompt_cache_breakpoint: { mode: 'explicit' },
          },
        ],
      },
      {
        type: 'function_call',
        namespace: 'app',
        call_id: 'c1',
        name: 'marketing__read_page',
        arguments: '{}',
      },
    ],
  });
});

it('tells what is searched and names the sources that the answer leaves out', async () => {
  await account.connect();
  const call = {
    type: 'web_search_call',
    id: 'ws1',
    status: 'completed',
    action: { type: 'search', queries: ['spring sale ideas'] },
  };
  const cite = (url: string, title: string) => ({ type: 'url_citation', url, title });
  answers = [
    stream(
      { type: 'response.output_item.added', item: { ...call, status: 'in_progress', action: {} } },
      { type: 'response.web_search_call.searching', item_id: 'ws1' },
      { type: 'response.output_item.done', item: call },
      {
        type: 'response.output_text.delta',
        item_id: 'm1',
        output_index: 1,
        delta: 'See [A](https://a.com/x).',
      },
      {
        type: 'response.output_text.annotation.added',
        annotation: cite('https://a.com/x?utm_source=openai', 'A'),
      },
      {
        type: 'response.completed',
        sequence_number: 7,
        response: {
          id: 'r1',
          output: [
            call,
            {
              type: 'message',
              content: [
                {
                  type: 'output_text',
                  annotations: [cite('https://b.com/?utm_source=openai', 'B [2] shop')],
                },
              ],
            },
          ],
        },
      }
    ),
  ];
  const { events } = await ask();
  expect(events.map(({ type }) => type)).toEqual([
    'response.output_text.delta',
    'response.output_text.delta',
    'response.completed',
  ]);
  expect(events[1].delta).toBe('\n\nMore sources:\n- [B  2  shop](https://b.com/)');
  expect(events[2].response.output.map(({ type }: { type: string }) => type)).toEqual(['message']);
  expect(searches).toEqual([
    { session: 'job-1', id: 'ws1', words: '', page: '', done: false },
    { session: 'job-1', id: 'ws1', words: 'spring sale ideas', page: '', done: true },
  ]);
});

it('leaves out the marks for sources that only OpenAI can read', async () => {
  await account.connect();
  const delta = (text: string) => ({
    type: 'response.output_text.delta',
    item_id: 'm',
    delta: text,
  });
  const mark = '\ue200cite\ue202turn3view0\ue201';
  const whole = `Done. ${mark}\n\nNext.`;
  answers = [
    stream(
      delta('Done. \ue200ci'),
      delta('te\ue202turn3view0'),
      delta('\ue201\n\nNext.'),
      { type: 'response.output_text.done', item_id: 'm', text: whole },
      {
        type: 'response.completed',
        response: {
          output: [{ type: 'message', content: [{ type: 'output_text', text: whole }] }],
        },
      }
    ),
  ];
  const { events } = await ask();
  const pieces = events.filter(({ type }) => type === 'response.output_text.delta');
  expect(pieces.map(({ delta: text }) => text).join('')).toBe('Done.\n\nNext.');
  expect(events.at(-2)!.text).toBe('Done.\n\nNext.');
  expect(JSON.stringify(events)).not.toContain('turn3view0');
});

it('names no sources for a step without text, which the engine could not read', async () => {
  await account.connect();
  answers = [
    stream(
      {
        type: 'response.output_text.annotation.added',
        annotation: { type: 'url_citation', url: 'https://a.com/', title: 'A' },
      },
      {
        type: 'response.completed',
        response: { id: 'r1', output: [{ type: 'function_call', call_id: 'c1', name: 'x' }] },
      }
    ),
  ];
  const { events } = await ask();
  expect(events.map(({ type }) => type)).toEqual(['response.completed']);
});

it('searches by itself in every chat with tools, unless the user has web search off', async () => {
  await account.connect();
  const app = expect.objectContaining({ type: 'namespace' });
  await ask({ tools: [tool('marketing__read_page')] });
  expect(asked[0].body.tools).toEqual([app, { type: 'web_search' }]);
  await ask({ tools: [] });
  expect(asked[1].body.tools).toEqual([]);
  const off = 'extensions:\n  search:\n    type: stdio\n    enabled: false\n';
  fs.writeFileSync(path.join(root, 'config.yaml'), off);
  await ask({ tools: [tool('marketing__read_page')] });
  expect(asked[2].body.tools).toEqual([app]);
});

it('finds out what a model takes, and remembers it', async () => {
  await account.connect();
  const capability = { code: 'subscription_sharing_unsupported_capability' };
  answers = [
    refusal(400, { ...capability, param: 'tools[1]', message: 'web_search is not supported' }),
    refusal(400, { ...capability, param: 'tools[0]', message: 'Unsupported tool' }),
  ];
  const tools = [tool('search__search_web')];
  expect((await ask({ tools })).status).toBe(200);
  expect(asked).toHaveLength(3);
  const group = expect.objectContaining({ type: 'namespace', tools });
  expect(asked[2].body).toMatchObject({
    tools: [],
    input: [{ type: 'additional_tools', role: 'developer', tools: [group] }],
  });
  await ask({ tools });
  expect(asked).toHaveLength(4);
  const { prompt_cache_options, ...rest } = asked[3].body;
  expect(rest).toEqual(asked[2].body);
  expect(prompt_cache_options).toEqual({ comparison_response_id: 'r' });
});

it('brings tools that few jobs need later, or all at once where OpenAI does not take that', async () => {
  await account.connect();
  const tools = ['enable_tools', 'marketing__site_crawl'].map(tool);
  const known = 'MCP tools available to enable: . Call enable_tools with exact tool_names.';
  const step = { type: 'function_call', call_id: 'c1', name: 'marketing__site_crawl' };
  const input = [
    {
      role: 'system',
      content: [{ type: 'input_text', text: `\`marketing__site_crawl\` ${known}` }],
    },
    step,
    { type: 'function_call_output', call_id: 'c1', output: 'ok' },
  ];
  await ask({ tools, input });
  const group = (names: string[]) => [
    expect.objectContaining({ type: 'namespace', name: 'app', tools: names.map(tool) }),
    { type: 'web_search' },
  ];
  expect(asked[0].body.tools).toEqual(group(['enable_tools']));
  expect((asked[0].body.input as unknown[]).slice(1, 3)).toEqual([
    { type: 'additional_tools', role: 'developer', tools: [tool('marketing__site_crawl')] },
    step,
  ]);
  answers = [refusal(400, { message: 'Invalid value: additional_tools' })];
  expect((await ask({ tools, input })).status).toBe(200);
  expect(asked[2].body.tools).toEqual(group(['enable_tools', 'marketing__site_crawl']));
  expect((asked[2].body.input as unknown[])[1]).toEqual({ ...step, namespace: 'app' });
  await ask({ tools, input });
  expect(asked).toHaveLength(4);
});

const SHARED = 'You are Brandy.';
const seo = { name: 'SEO Specialist', instructions: 'Find changes.' } as MarketingAgent;
const OWN = `\n\n${agentRecipe(seo, 'Look at my site').instructions}`;
const system = (text: string) => ({
  type: 'message',
  role: 'system',
  content: [{ type: 'input_text', text }],
});
const finished = (id: string, input: number, cached: number) =>
  stream({
    ...done,
    response: {
      id,
      output: [],
      usage: {
        input_tokens: input,
        input_tokens_details: { cached_tokens: cached, cache_write_tokens: 0 },
        output_tokens: 20,
      },
      prompt_cache_diagnostics: { type: 'cache_miss', reason: 'tools_changed' },
    },
  });

it('lets OpenAI find again what it has read before', async () => {
  await account.connect();
  const body = {
    tools: [tool('marketing__read_page')],
    input: [system(SHARED + OWN)],
    prompt_cache_key: '20261229_1',
  };
  answers = [finished('r1', 9000, 0), finished('r2', 9200, 8900)];
  await ask(body);
  await ask(body);
  await ask(body, key, 'job-2');
  const [first, second, other] = asked;
  const id = first.headers['thread-id'];
  expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  expect(second.headers['thread-id']).toBe(id);
  expect(other.headers['thread-id']).not.toBe(id);
  // All threads begin with the same text, so what one has paid for helps the others.
  expect(new Set(asked.map(({ headers }) => headers['session-id'])).size).toBe(1);
  expect(new Set(asked.map(({ body }) => body.prompt_cache_key)).size).toBe(1);
  expect(first.body.prompt_cache_key).toBe(first.headers['session-id']);
  expect(first.body.input).toEqual([
    {
      type: 'message',
      role: 'developer',
      content: [
        { type: 'input_text', text: SHARED, prompt_cache_breakpoint: { mode: 'explicit' } },
        { type: 'input_text', text: OWN },
      ],
    },
  ]);
  expect(first.body.prompt_cache_options).toBeUndefined();
  expect(second.body.prompt_cache_options).toEqual({ comparison_response_id: 'r1' });
  expect(other.body.prompt_cache_options).toBeUndefined();
});

it('writes down what each step took, without what was said', async () => {
  await account.connect();
  answers = [
    (res) => {
      res.setHeader('x-codex-primary-used-percent', '42.5');
      res.setHeader('x-codex-primary-window-minutes', '300');
      res.setHeader('x-codex-primary-reset-at', String(Math.floor(Date.now() / 1000) + 3600));
      finished('r1', 9000, 8900)(res);
    },
  ];
  await ask({ input: [system('A secret plan')] });
  await ask({}, key, 'job-2');
  expect(use.state('job-1')).toEqual({
    steps: 2,
    here: 1,
    limits: [{ name: '5-hour limit', used: 42.5, resetsAt: expect.any(String) }],
  });
  const text = fs.readFileSync(path.join(root, 'brandy', 'chatgpt-use.jsonl'), 'utf8');
  expect(JSON.parse(text.split('\n')[0])).toEqual({
    at: expect.any(Number),
    thread: 'job-1',
    model: 'gpt-6.2-sol',
    read: 9000,
    known: 8900,
    kept: 0,
    wrote: 20,
    why: 'cache_miss: tools_changed',
  });
  expect(text).not.toContain('secret');
  // The app may have been closed in between.
  expect(new ChatGptUse(root).state('job-2')).toMatchObject({ steps: 2, here: 1 });
});

it('goes on without help for finding text again where OpenAI does not take it', async () => {
  await account.connect();
  const capability = { code: 'subscription_sharing_unsupported_capability' };
  const body = { input: [system(SHARED + OWN)], reasoning: { effort: 'low' } };
  answers = [
    refusal(400, {
      code: 'unknown_parameter',
      param: 'input[0].content[0].prompt_cache_breakpoint',
    }),
    refusal(400, { ...capability, param: 'reasoning.context', message: 'Unsupported value' }),
  ];
  expect((await ask(body)).status).toBe(200);
  expect(asked[2].body).toMatchObject({ reasoning: { effort: 'low' } });
  expect(JSON.stringify(asked[2].body)).not.toMatch(/breakpoint|cache_options|all_turns/);
  await ask(body);
  expect(asked).toHaveLength(4);
});

it('says that the limit is reached when OpenAI only notices it after it began', async () => {
  await account.connect();
  const error = {
    code: 'subscription_sharing_usage_limit_exceeded',
    message: 'Limit reached.',
  };
  const begun = { type: 'response.created', response: { id: 'r' } };
  const failed = { type: 'response.failed', response: { id: 'r', error } };
  answers = [
    stream(begun, failed),
    stream(begun, { type: 'response.output_text.delta', delta: 'Half an' }, failed),
  ];
  expect(await ask()).toMatchObject({
    status: 401,
    text: expect.stringContaining('Limit reached. (ChatGPT: usage_limit_exceeded)'),
  });
  const half = await ask();
  expect(half.status).toBe(200);
  expect(half.events.map(({ type }) => type)).toEqual([
    'response.created',
    'response.output_text.delta',
    'response.failed',
  ]);
});

it('says once, and with a mark, that the plan has reached its limit', async () => {
  await account.connect();
  answers = [
    refusal(429, { code: 'subscription_sharing_usage_limit_exceeded', message: 'Limit reached.' }),
  ];
  expect(await ask()).toMatchObject({
    status: 401,
    text: expect.stringContaining('Limit reached. (ChatGPT: usage_limit_exceeded)'),
  });
});

it('leaves other errors as they are, so that the engine can act on them', async () => {
  await account.connect();
  const error = { code: 'context_length_exceeded', message: 'Too long' };
  answers = [refusal(400, error)];
  const { status, text } = await ask();
  expect(status).toBe(400);
  expect(JSON.parse(text)).toEqual({ error });
  answers = [(res) => reply(res, 403, { detail: 'Not in your region' })];
  expect(await ask()).toMatchObject({
    status: 403,
    text: expect.stringContaining('Not in your region'),
  });
});
