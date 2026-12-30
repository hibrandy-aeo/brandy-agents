import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ConnectedTools } from '../connected';
import { read, serve } from '../localServer';

let tool: http.Server;
let ours: http.Server;
let address: string;
let tools: ConnectedTools;
let keys: string[];
let seen: { key?: string; body: string }[];
let answer: (req: IncomingMessage, res: ServerResponse) => void;

beforeEach(async () => {
  seen = [];
  keys = ['old', 'new'];
  tool = http.createServer(async (req, res) => {
    seen.push({ key: req.headers.authorization, body: String(await read(req)) });
    answer(req, res);
  });
  await new Promise<void>((resolve) => tool.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${(tool.address() as AddressInfo).port}/mcp`;
  tools = new ConnectedTools(
    {
      addressOf: (name) => (name === 'My Tool' ? address : undefined),
      keyOf: async (_name, refused) => keys[refused ? 1 : 0],
    },
    (url, init) => fetch(url, init)
  );
  const { server, port } = await serve((req, res) => tools.answer(req, res));
  ours = server;
  Object.assign(process.env, tools.env(port));
});
afterEach(() => {
  ours.close();
  tool.close();
  tool.closeAllConnections();
});

const ask = (
  message: object,
  name = 'My Tool',
  key = process.env.BRANDY_TOOLS_SERVICES_KEY,
  chat?: string
) =>
  fetch(
    `${process.env.BRANDY_TOOLS_SERVICES_URL}${encodeURIComponent(name)}?${new URLSearchParams({ to: address, ...(chat && { chat }) })}`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', ...message }),
    }
  );
const list = { id: 2, method: 'tools/list' };
const closed = (_req: IncomingMessage, res: ServerResponse) => res.writeHead(401).end();

it('signs in for the agent and gets a new key when the tool wants one', async () => {
  answer = (req, res) =>
    req.headers.authorization === 'Bearer new' ? res.end('{"id":2}') : closed(req, res);
  expect(await (await ask(list)).json()).toEqual({ id: 2 });
  expect(seen.map(({ key }) => key)).toEqual(['Bearer old', 'Bearer new']);
  expect(JSON.parse(seen[1].body)).toMatchObject(list);
});

it('gives the key to nobody else', async () => {
  answer = (_req, res) => res.end('{}');
  expect((await ask(list, 'My Tool', 'guess')).status).toBe(401);
  expect(seen).toEqual([]);
  await ask(list, 'Other');
  expect(seen[0].key).toBeUndefined();
});

it('says who has to sign in when the tool stays closed', async () => {
  answer = closed;
  const hello = await (await ask({ id: 1, method: 'initialize', params: {} })).json();
  expect(hello.result.instructions).toContain('not signed in to My Tool');
  expect((await (await ask(list)).json()).result).toEqual({ tools: [] });
  expect((await ask({ method: 'notifications/initialized' })).status).toBe(202);
  expect((await (await ask({ id: 3, method: 'tools/call' })).json()).error.message).toContain(
    'Plugins'
  );
});

it('keeps one sentence of what a tool says about itself, also from a stream that stays open', async () => {
  const result = { instructions: 'Search  and edit pages. Then a long manual.', capabilities: {} };
  answer = (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': 's1' });
    res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n\n`);
  };
  const hello = await ask({ id: 1, method: 'initialize', params: {} });
  expect(hello.headers.get('mcp-session-id')).toBe('s1');
  expect((await hello.json()).result.instructions).toBe('Search and edit pages.');
});

const many = [...'abcdefg'].map((name) => ({ name }));
const listed = async (chat?: string) =>
  (await (await ask(list, 'My Tool', undefined, chat)).json()).result.tools as {
    name: string;
    description: string;
  }[];
const offer = (tools: object[]) => {
  answer = (_req, res) => res.end(JSON.stringify({ jsonrpc: '2.0', id: 2, result: { tools } }));
};

it('shows many tools only to a chat that asked for them', async () => {
  offer(many);
  expect(await listed()).toEqual(many);
  const [only, ...rest] = await listed('chat1');
  expect(rest).toEqual([]);
  expect(only.name).toBe('open_tools');
  expect(only.description).toContain('Its tools: a, b, c');

  const before = seen.length;
  const call = { id: 3, method: 'tools/call', params: { name: 'open_tools', arguments: {} } };
  const told = await (await ask(call, 'My Tool', undefined, 'chat1')).text();
  expect(told.indexOf('tools/list_changed')).toBeGreaterThan(-1);
  expect(told.indexOf('tools/list_changed')).toBeLessThan(told.indexOf('"id":3'));
  expect(seen).toHaveLength(before);

  expect(await listed('chat1')).toEqual(many);
  expect(await listed('chat2')).toHaveLength(1);
});

it('shows few tools right away', async () => {
  offer(many.slice(0, 5));
  expect(await listed('chat1')).toHaveLength(5);
});

it('says that its list can change, and knows no other way to say hello', async () => {
  const result = { capabilities: { tools: {}, prompts: {} } };
  answer = (_req, res) => res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  const hello = await ask({ id: 1, method: 'initialize', params: {} }, 'My Tool', undefined, 'c');
  expect((await hello.json()).result.capabilities).toEqual({
    tools: { listChanged: true },
    prompts: {},
  });
  const before = seen.length;
  expect((await (await ask({ id: 4, method: 'server/discover' })).json()).error.code).toBe(-32601);
  expect(seen).toHaveLength(before);
});
