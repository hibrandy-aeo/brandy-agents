import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sharedServer } from '../src/shared.js';

const root = mkdtempSync(path.join(tmpdir(), 'brandy-shared-'));
const folders = ['one', 'two'].map((name) => path.join(root, name));
const KEY = { authorization: 'Bearer secret' };
const running = [];
let base;

function start(env = {}) {
  const program = spawn(process.execPath, [fileURLToPath(new URL('../src/main.js', import.meta.url)), 'shared'], {
    env: { ...process.env, BRANDY_CONFIG_DIR: root, BRANDY_TOOLS_KEY: 'secret', ...env },
  });
  running.push(program);
  return new Promise((ok) => program.stdout.once('data', (port) => ok({ program, port: +port })));
}

const post = (at, body, headers = KEY) => fetch(at, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) });
async function ask(tool, folder, method, params = {}) {
  const res = await post(`${base}/${tool}?${new URLSearchParams({ folder })}`, { method, params });
  assert.equal(res.status, 200);
  return (await res.json()).result;
}
const call = (tool, folder, name, args, _meta) => ask(tool, folder, 'tools/call', { name, arguments: args, _meta });

before(async () => {
  folders.forEach((folder, i) => {
    mkdirSync(folder);
    writeFileSync(path.join(folder, 'ads.csv'), `Search term,Clicks,Cost,Conversions\nword ${i},50,${100 + i},0\n`);
  });
  mkdirSync(path.join(root, 'brandy'));
  const brands = folders.map((dir, i) => ({ id: `b${i}`, name: `Brand ${i}`, dir }));
  writeFileSync(path.join(root, 'brandy', 'brands.json'), JSON.stringify({ brands }));
  base = `http://127.0.0.1:${(await start()).port}`;
});
after(() => {
  running.forEach((program) => program.kill());
  rmSync(root, { recursive: true, force: true });
});

test('one program serves every chat, each in its own folder', async () => {
  const checks = Array.from({ length: 20 }, (_, i) => call('marketing', folders[i % 2], 'ads_waste_check', { file: 'ads.csv' }));
  (await Promise.all(checks)).forEach(({ content }, i) => assert.match(content[0].text, new RegExp(`word ${i % 2}`)));
});

test('the folder that comes with a call wins over the one of the start', async () => {
  const { content } = await call('marketing', folders[0], 'ads_waste_check', { file: 'ads.csv' }, { 'agent-working-dir': folders[1] });
  assert.match(content[0].text, /word 1/);
});

test('a new chat begins with what is remembered by now, for its own brand', async () => {
  assert.doesNotMatch((await ask('memory', folders[0], 'initialize')).instructions, /green/);
  await call('memory', folders[1], 'remember', { text: 'Likes green', about: 'user' });
  await call('memory', folders[1], 'remember', { text: 'Sells tea', about: 'brand' });
  const [first, second] = await Promise.all(folders.map((folder) => ask('memory', folder, 'initialize')));
  assert.match(first.instructions, /green/);
  assert.doesNotMatch(first.instructions, /tea/);
  assert.match(second.instructions, /tea/);
});

test('web search follows the switch of the user in the next chat', async () => {
  const config = path.join(root, 'config.yaml');
  const { instructions } = await ask('search', '', 'initialize');
  assert.doesNotMatch(instructions, /is off/);
  writeFileSync(config, 'extensions:\n  search:\n    enabled: false\n');
  assert.match((await ask('search', '', 'initialize')).instructions, /is off/);
  rmSync(config);
});

test('only the app gets in', async () => {
  const status = async (tool, headers) => (await post(`${base}/${tool}`, { method: 'ping' }, headers)).status;
  assert.equal(await status('marketing', {}), 401);
  assert.equal(await status('marketing', { authorization: 'Bearer guess' }), 401);
  assert.equal(await status('marketing', { ...KEY, origin: 'https://example.com' }), 401);
  assert.equal(await status('constructor'), 404);
  assert.equal((await fetch(`${base}/marketing`, { headers: KEY })).status, 405);
  assert.equal((await fetch(`${base}/marketing`, { method: 'POST', headers: KEY, body: 'no' })).status, 400);
  assert.equal((await post(`${base}/marketing`, { id: undefined, method: 'notifications/initialized' })).status, 202);
});

test('begins to answer while a tool still works, because Claude Code hangs up after a minute', async () => {
  const server = sharedServer({ configDir: root, key: 'secret', patience: 20 });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const res = await post(`http://127.0.0.1:${server.address().port}/threads`, {
    method: 'tools/call',
    params: { name: 'list_threads', arguments: {}, _meta: { 'agent-session-id': 's1' } },
  });
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  const requests = path.join(root, 'brandy', 'requests');
  const [asked] = readdirSync(requests).filter((name) => name.endsWith('.json'));
  assert.equal(JSON.parse(readFileSync(path.join(requests, asked), 'utf8')).session, 's1');
  writeFileSync(path.join(requests, asked.replace('.json', '.answer')), JSON.stringify({ text: 'None yet' }));
  const [life, event] = (await res.text()).split('\n\n');
  assert.match(life, /^: /);
  const { id, result } = JSON.parse(event.split('data: ')[1]);
  assert.equal(id, 1);
  assert.deepEqual(result, { content: [{ type: 'text', text: 'None yet' }] });
  server.closeAllConnections();
  server.close();
});

test('comes back at the same address, and goes when the app goes', async () => {
  const first = await start();
  const gone = new Promise((ok) => first.program.once('exit', ok));
  first.program.stdin.end();
  assert.equal(await gone, 0);
  assert.equal((await start({ BRANDY_TOOLS_PORT: String(first.port) })).port, first.port);
});
