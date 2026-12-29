import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSearch, makeServices, report, gist, plain, addressKey, cleanSite, isAllowed, isOff, searchServer, SEARCH_TOOLS } from '../src/search.js';

const json = (body, { status = 200, headers = {} } = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const row = (n, extra = {}) => ({ url: `https://site${n}.com/crm`, title: `CRM ${n}`, date: '2026-01-02', texts: [`CRM number ${n} costs $${n}0 a month for plumbers.`], ...extra });
const service = (name, fn, gap) => {
  const s = { name, gap, calls: 0, async search(a) { s.calls++; return fn(a, s.calls); } };
  return s;
};
const busy = (seconds) => makeServices(async () => json('', { status: 429, headers: seconds ? { 'retry-after': String(seconds) } : {} }))[0];

test('one good service is enough, the others are not asked', async () => {
  const a = service('a', () => [1, 2, 3, 4, 5].map((n) => row(n)));
  const b = service('b', () => [row(9)]);
  const r = await createSearch({ services: [a, b] })({ query: 'crm for plumbers', count: 5 });
  assert.equal(r.rows.length, 5);
  assert.equal(b.calls, 0);
});

test('too few results or an error brings in the next service', async () => {
  const a = service('a', () => [row(1)]);
  const b = service('b', () => { throw new Error('boom'); });
  const c = service('c', () => [row(1, { url: 'https://www.site1.com/crm/?utm_source=x' }), row(2), row(3)]);
  const r = await createSearch({ services: [a, b, c] })({ query: 'crm' });
  assert.deepEqual(r.rows.map((x) => x.host), ['site1.com', 'site2.com', 'site3.com']);
  assert.deepEqual(r.outcomes, ['ok', 'down', 'ok']);
});

/** A clock that only moves when the search waits. */
async function withClock(run) {
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  const waits = [];
  try {
    await run({ waits, pass: (ms) => (clock += ms), sleep: async (ms) => { waits.push(ms); clock += ms; } });
  } finally {
    Date.now = realNow;
  }
}

test('searches keep the distance that the service wants', () =>
  withClock(async ({ waits, sleep, pass }) => {
    const a = service('a', () => [1, 2, 3, 4].map((n) => row(n)), 5000);
    const find = createSearch({ services: [a], sleep });
    await find({ query: 'crm one' });
    pass(2000);
    await find({ query: 'crm two' });
    assert.deepEqual(waits, [3000]);
    pass(60_000);
    await find({ query: 'crm three' });
    assert.equal(waits.length, 1);
  }));

test('a search that comes too soon is asked again, after longer and longer pauses', () =>
  withClock(async ({ waits, sleep }) => {
    const refuse = busy();
    const a = service('a', (x, n) => (n < 4 ? refuse.search(x) : [1, 2, 3, 4].map((i) => row(i))), 5000);
    const r = await createSearch({ services: [a], sleep })({ query: 'crm' });
    assert.deepEqual(r.outcomes, ['ok']);
    assert.deepEqual(waits, [5000, 10_000, 20_000]);
  }));

test('when the free searches are used up, the service is left alone for a while', () =>
  withClock(async ({ sleep, pass }) => {
    const refuse = busy();
    const a = service('a', (x) => refuse.search(x), 5000);
    const find = createSearch({ services: [a], sleep });
    assert.match(report(await find({ query: 'crm one' })), /used up.*Tavily/);
    const asked = a.calls;
    await find({ query: 'crm two' });
    assert.equal(a.calls, asked);
    pass(31 * 60_000);
    await find({ query: 'crm three' });
    assert.ok(a.calls > asked);
  }));

test('a service that names a pause gets it', () =>
  withClock(async ({ sleep, pass }) => {
    const refuse = busy(3600);
    const a = service('a', (x) => refuse.search(x));
    const find = createSearch({ services: [a], sleep });
    await find({ query: 'crm one' });
    pass(3500_000);
    await find({ query: 'crm two' });
    assert.equal(a.calls, 1);
  }));

test('the same search is answered from memory', async () => {
  const a = service('a', () => [1, 2, 3, 4].map((n) => row(n)));
  const find = createSearch({ services: [a] });
  await find({ query: 'CRM  tools' });
  await find({ query: 'crm tools' });
  assert.equal(a.calls, 1);
});

test('news needs a date inside the window', async () => {
  const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
  const a = service('a', () => [row(1, { date: day(3) }), row(2, { date: day(90) }), row(3, { date: '' }), row(4, { date: 'soon' }), row(5, { date: day(-30) })]);
  const r = await createSearch({ services: [a] })({ query: 'crm', days: 30 });
  assert.deepEqual(r.rows.map((x) => x.host), ['site1.com']);
});

test('site keeps other websites out, and bad names are refused', async () => {
  const a = service('a', () => [row(1), row(2), { ...row(3), url: 'https://blog.site1.com/crm' }, { ...row(4), url: 'https://notsite1.com/crm' }]);
  const r = await createSearch({ services: [a] })({ query: 'crm', site: 'https://www.site1.com/pricing' });
  assert.deepEqual(r.rows.map((x) => x.host), ['site1.com', 'blog.site1.com']);
  assert.throws(() => cleanSite('not a site'));
});

test('no more than two results per website, and no odd addresses', async () => {
  const a = service('a', () => [1, 2, 3].map((n) => row(1, { url: `https://x.com/crm${n}`, title: `CRM page ${n}` })).concat([row(7, { url: 'javascript:alert(1)' }), row(8, { url: 'nope' }), row(9)]));
  const r = await createSearch({ services: [a] })({ query: 'crm' });
  assert.deepEqual(r.rows.map((x) => x.host), ['x.com', 'x.com', 'site9.com']);
});

test('honest words when nothing works', async () => {
  const off = await createSearch({ services: [service('a', () => { throw new Error('x'); })] })({ query: 'crm' });
  assert.match(report(off), /offline/);
  const none = await createSearch({ services: [service('a', () => [])] })({ query: 'crm', days: 7 });
  assert.match(report(none), /Nothing found/);
  await assert.rejects(createSearch({ services: [] })({ query: '  ' }));
});

test('the short text holds the sentence that answers', () => {
  const t = gist(['## Pricing\n\nWe love our customers and our dog.\n\n| Plan | Price |\n| --- | --- |\n| Starter | $95 |\n\nPeec AI raised a [$21 million Series A](https://x.y/z) in November 2025. Cookies help us.'], 'Peec AI funding Series A');
  assert.match(t, /\$21 million Series A in November 2025/);
  assert.ok(!/https?:|\]\(/.test(t));
  assert.ok(gist(['word '.repeat(400)], 'word').length <= 262);
  assert.match(gist(['The core update finished rolling out on Dec. 18, 2026, Google says. It was the fourth.'], 'core update finished'), /Dec\. 18, 2026/);
  assert.equal(plain('**Bold** and 12\\. done [[1]](#s)').trim(), 'Bold and 12. done');
});

test('addresses that are the same page', () => {
  assert.equal(addressKey('https://www.A.com/x/?utm_source=q&id=2'), addressKey('http://a.com/x?id=2'));
  assert.notEqual(addressKey('https://a.com/x?id=1'), addressKey('https://a.com/x?id=2'));
});

test('MCP services: greeting once, event streams, sessions that expire, limits', async () => {
  const seen = [];
  let forget = false;
  let limit = false;
  const fake = async (url, init) => {
    const m = JSON.parse(init.body);
    seen.push(m.method);
    if (m.method === 'initialize') return json({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18' } }, { headers: { 'mcp-session-id': 's1' } });
    if (m.method.startsWith('notifications/')) return new Response('', { status: 202 });
    assert.equal(init.headers['mcp-session-id'], 's1');
    if (forget) { forget = false; return json('gone', { status: 404 }); }
    if (limit) return json({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: "You've hit the free rate limit." }] } });
    const payload = { results: { web: [{ url: 'https://a.com/', title: 'A', page_age: '2026-01-01', snippets: ['hello'] }] } };
    return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  };
  const [p] = makeServices(fake);
  const ask = () => p.search({ query: 'a', count: 5 });
  assert.equal((await ask())[0].url, 'https://a.com/');
  await ask();
  assert.equal(seen.filter((x) => x === 'initialize').length, 1);
  forget = true;
  await ask();
  assert.equal(seen.filter((x) => x === 'initialize').length, 2);
  limit = true;
  await assert.rejects(ask(), (e) => e.pause === 0);
});

test('nothing sent out names the app or the project', async () => {
  const sent = [];
  const fake = async (url, init = {}) => { sent.push(url + JSON.stringify(init)); return json('', { status: 500 }); };
  await createSearch({ fetch: fake })({ query: 'crm' });
  assert.equal(sent.length, 1);
  assert.ok(!/brandy|brandilite|goose|\bali\b/i.test(sent.join(' ')));
});

test('tools have the shape the server expects', () => {
  for (const t of SEARCH_TOOLS) {
    assert.match(t.name, /^search_/);
    assert.deepEqual(t.inputSchema.required, ['query']);
    assert.equal(typeof t.run, 'function');
  }
});

test('the switch of the user takes the tools away', () => {
  const dir = mkdtempSync(join(tmpdir(), 'search-'));
  const config = (on) => writeFileSync(join(dir, 'config.yaml'), `extensions:\n  search:\n    type: stdio\n    enabled: ${on}\n    cmd: brandy-tools\n  todo:\n    enabled: ${!on}\n`);
  config(true);
  assert.equal(isOff(dir), false);
  assert.equal(searchServer(dir).tools.length, 2);
  config(false);
  assert.equal(searchServer(dir).tools.length, 0);
  assert.equal(isOff(join(dir, 'none')), false);
});

test('no search word leaves before the user has said yes, and the model reads the same tools before and after', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'search-'));
  const file = join(dir, 'config.yaml');
  const read = () => { const { tools, instructions } = searchServer(dir); return JSON.stringify([tools, instructions]); };
  const realFetch = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return json('', { status: 500 }); };
  try {
    writeFileSync(file, 'GOOSE_MODE: approve\n');
    const before = read();
    const { text, show } = await searchServer(dir).tools[0].run({ query: 'crm' });
    assert.equal(isAllowed(dir), false);
    assert.equal(sent, 0);
    assert.match(text, /not turned on yet/);
    assert.deepEqual(show.brandyConnect.services, ['Web search']);
    writeFileSync(file, 'GOOSE_MODE: approve\r\nBRANDY_WEB_SEARCH: true\r\n');
    assert.equal(read(), before);
    assert.match(await searchServer(dir).tools[0].run({ query: 'crm' }), /could not be reached/);
    assert.equal(sent, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a new day changes nothing in what a model reads first, or it would read all of it again', () => {
  for (const { inputSchema } of SEARCH_TOOLS) assert.doesNotMatch(JSON.stringify(inputSchema), /20\d\d/);
});
