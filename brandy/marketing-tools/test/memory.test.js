import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { brandFor, memoryServer, readMemories } from '../src/memory.js';
import { handle } from '../src/server.js';

let config;
const HOME = path.join(tmpdir(), 'brandy-home');
const brands = [
  { id: 'b1', name: 'Fernleaf', dir: HOME },
  { id: 'b2', name: 'Oak', dir: path.join(HOME, 'Oak') },
];
const folder = () => path.join(config, 'brandy', 'memory');
const open = (dir = HOME) => memoryServer(config, dir);
const call = async (server, name, args, _meta) => {
  const reply = await handle({ id: 1, method: 'tools/call', params: { name, arguments: args, _meta } }, server);
  return { text: reply.result.content[0].text, failed: !!reply.result.isError };
};

beforeEach(() => {
  config = mkdtempSync(path.join(tmpdir(), 'memory-'));
  mkdirSync(path.join(config, 'brandy'));
  writeFileSync(path.join(config, 'brandy', 'brands.json'), JSON.stringify({ brands }));
});
afterEach(() => rmSync(config, { recursive: true, force: true }));

test('what one job saves, the next job knows', async () => {
  assert.match(open().instructions, /remember nothing/);
  await call(open(), 'remember', { text: ' Write in\nBritish English. ', about: 'user' }, { 'agent-session-id': 's1' });
  const [saved] = readMemories(folder());
  assert.deepEqual([saved.text, saved.brand, saved.by, saved.job], ['Write in British English.', undefined, 'agent', 's1']);
  assert.match(open().instructions, new RegExp(`\\[${saved.id}\\] Write in British English\\.`));
});

test('a memory of one brand stays with that brand', async () => {
  await call(open(path.join(HOME, 'Oak', 'posts')), 'remember', { text: 'Oak ships in two days.' });
  assert.equal(readMemories(folder())[0].brand, 'b2');
  assert.match(open(path.join(HOME, 'Oak')).instructions, /About the brand Oak:\n- \[\w+\] Oak ships/);
  assert.doesNotMatch(open(HOME).instructions, /Oak ships/);
  assert.equal(brandFor(brands, '/somewhere/else'), undefined);
});

test('a scheduled run knows every brand, each under its own name', async () => {
  await call(open(path.join(HOME, 'Oak')), 'remember', { text: 'Oak ships in two days.' });
  await call(open(HOME), 'remember', { text: 'Fernleaf sells tea.' });
  const { instructions } = open('/somewhere/else');
  assert.match(instructions, /About the brand Fernleaf:\n- \[\w+\] Fernleaf sells tea/);
  assert.match(instructions, /About the brand Oak:\n- \[\w+\] Oak ships/);
});

test('says the same thing once, and corrects instead of piling up', async () => {
  const server = open();
  await call(server, 'remember', { text: 'Posts go out on Monday.' });
  assert.match((await call(server, 'remember', { text: 'posts go out on monday' })).text, /already/);
  const [{ id }] = readMemories(folder());
  await call(server, 'remember', { text: 'Posts go out on Tuesday.', replaces: `[${id}]` });
  assert.deepEqual(readMemories(folder()).map(({ text, brand }) => [text, brand]), [['Posts go out on Tuesday.', 'b1']]);
  assert.match((await call(server, 'forget', { id })).text, /Forgotten: Posts go out on Tuesday/);
  assert.equal((await call(server, 'forget', { id })).failed, true);
  assert.deepEqual(readdirSync(folder()), []);
});

test('never keeps a secret or a whole page', async () => {
  assert.equal((await call(open(), 'remember', { text: 'The key is sk-abcdefghijklmnopqrstuvwx' })).failed, true);
  assert.equal((await call(open(), 'remember', { text: 'word '.repeat(200) })).failed, true);
  assert.deepEqual(readMemories(folder()), []);
});

test('gives the newest ones and finds the rest', async () => {
  mkdirSync(folder(), { recursive: true });
  for (let i = 0; i < 80; i++)
    writeFileSync(path.join(folder(), `m${i}.json`), JSON.stringify({ text: `Fact number ${i} about ${i === 3 ? 'the harbour shop' : 'something'} ${'x'.repeat(60)}`, at: `2026-01-01T00:00:${String(i).padStart(2, '0')}Z` }));
  const server = open();
  assert.ok(server.instructions.length < 6500);
  assert.match(server.instructions, /Fact number 79/);
  assert.doesNotMatch(server.instructions, /harbour/);
  assert.match((await call(server, 'recall', { words: 'harbour shop' })).text, /Fact number 3 /);
});

test('does nothing when the user turned it off, and survives a broken file', () => {
  mkdirSync(folder(), { recursive: true });
  writeFileSync(path.join(folder(), 'bad.json'), '{');
  assert.deepEqual(readMemories(folder()), []);
  writeFileSync(path.join(config, 'brandy', 'memory.json'), JSON.stringify({ on: false }));
  assert.deepEqual(open().tools, []);
  assert.equal(readFileSync(path.join(folder(), 'bad.json'), 'utf8'), '{');
});
