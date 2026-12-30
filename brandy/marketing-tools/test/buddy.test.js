import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buddyServer } from '../src/buddy.js';
import { judge } from '../src/rules.js';
import { handle } from '../src/server.js';

const call = (server, name, args) =>
  handle({ id: 1, method: 'tools/call', params: { name, arguments: args, _meta: { 'agent-session-id': 'b1' } } }, server).then((reply) => reply.result);

test('a note goes to the app, a password does not', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-buddy-'));
  const folder = path.join(dir, 'brandy', 'requests');
  const answered = (async () => {
    for (;;) {
      const name = existsSync(folder) && readdirSync(folder).find((file) => file.endsWith('.json'));
      if (name) {
        writeFileSync(path.join(folder, name.replace('.json', '.answer')), JSON.stringify({ text: 'Kept.' }));
        return JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
      }
      await new Promise((done) => setTimeout(done, 10));
    }
  })();
  const reply = await call(buddyServer(dir), 'keep_note', { note: 'Likes short answers.' });
  assert.equal(reply.content[0].text, 'Kept.');
  assert.equal((await answered).tool, 'keep_note');
  const secret = await call(buddyServer(dir, 100), 'keep_note', { note: `Key ghp_${'a'.repeat(36)}` });
  assert.equal(secret.isError, true);
  assert.match(secret.content[0].text, /access key/);
});

test('it reads files of this computer and nothing from the web', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-buddy-'));
  const file = path.join(dir, 'plan.txt');
  writeFileSync(file, 'Launch on Monday');
  assert.match((await call(buddyServer(dir), 'read_file', { path: file })).content[0].text, /Launch on Monday/);
  assert.equal((await call(buddyServer(dir), 'read_file', { path: 'https://example.com/a.txt' })).isError, true);
});

test('files outside the working folder still need the yes of the user', () => {
  const rules = { on: true, blockedSites: [], bannedWords: [], actions: { outside: 'ask' } };
  const ask = (file) => judge(rules, { tool_name: 'buddy__read_file', tool_input: { path: file }, working_dir: '/work' }).decision;
  assert.equal(ask('/work/a.txt'), 'allow');
  assert.equal(ask('/etc/passwd'), 'ask');
});
