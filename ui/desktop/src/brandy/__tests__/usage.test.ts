import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it } from 'vitest';
import { Usage } from '../usage';

let root: string;
let db: DatabaseSync;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-usage-'));
  const dir = path.join(root, 'data', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(path.join(dir, 'sessions.db'));
  db.exec(`
    create table sessions (id text primary key, parent_session_id text, schedule_id text);
    create table messages (id integer primary key autoincrement, session_id text, content_json text);
    create table usage_ledger (id integer primary key, session_id text, created_timestamp integer,
      input_tokens integer, output_tokens integer, total_tokens integer, cache_read_tokens integer)`);
});

const chat = (id: string, parent: string | null = null, schedule: string | null = null) =>
  db.prepare('insert into sessions values (?, ?, ?)').run(id, parent, schedule);
const used = (id: string, input: number, output: number, total: number, known: number | null) =>
  db
    .prepare('insert into usage_ledger values (null, ?, 100, ?, ?, ?, ?)')
    .run(id, input, output, total, known);
const say = (id: string, ...content: object[]) =>
  db.prepare('insert into messages values (null, ?, ?)').run(id, JSON.stringify(content));
const step = (id: string, args: object) => ({
  type: 'toolRequest',
  id,
  toolCall: { status: 'success', value: { name: 'write', arguments: args } },
});

it('counts text the model had seen before once, whichever way a service reports it', () => {
  chat('chatgpt');
  used('chatgpt', 1000, 50, 1050, 800);
  chat('claude', null, 'monday');
  used('claude', 10, 40, 5050, null);
  const { since, chats } = new Usage(root).report();
  expect(since).toBe(100_000);
  expect(chats.map(({ tokens }) => tokens)).toEqual([
    { input: 200, output: 50, cache: 800 },
    { input: 10, output: 40, cache: 5000 },
  ]);
  expect(chats[1].schedule).toBe('monday');
});

it('adds the work of a helper to the chat that called it', () => {
  chat('main');
  chat('helper', 'main');
  used('main', 10, 1, 11, 0);
  used('helper', 20, 2, 22, 0);
  say('helper', step('a', { path: 'plan.md', content: 'One\nTwo\n' }));
  expect(new Usage(root).report().chats).toEqual([
    {
      id: 'main',
      schedule: null,
      tokens: { input: 30, output: 3, cache: 0 },
      code: { added: 2, removed: 0 },
      files: ['plan.md'],
    },
  ]);
});

it('counts changed lines, leaves out what failed, and reads on from where it was', () => {
  chat('a');
  say('a', step('1', { file_path: 'a.html', content: 'x' }));
  const usage = new Usage(root);
  expect(usage.report().chats[0].code).toEqual({ added: 1, removed: 0 });

  say('a', step('2', { path: 'a.html', before: 'x\ny', after: 'x\nz\nw' }));
  say('a', step('3', { path: 'b.html', content: 'x' }));
  say('a', {
    type: 'toolResponse',
    id: '3',
    toolResult: { status: 'success', value: { isError: true, content: [] } },
  });
  // Summing up a chat writes it again.
  say('a', step('1', { file_path: 'a.html', content: 'x' }));
  const [{ code, files }] = usage.report().chats;
  expect(code).toEqual({ added: 3, removed: 1 });
  expect(files).toEqual(['a.html']);
});

it('has nothing to tell before the first chat', () => {
  expect(new Usage(path.join(root, 'new')).report()).toEqual({ since: null, chats: [] });
});
