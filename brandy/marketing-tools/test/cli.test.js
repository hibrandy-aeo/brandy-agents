import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { findEditors, installedVersion } from '../../vscode-extension/src/editors.mjs';
import { configDirOf, lines, readRecord } from '../../vscode-extension/src/link.mjs';
import { zip } from '../../vscode-extension/src/pack.mjs';
import { sameFolder } from '../src/cli/chat.js';
import { Editor, readKeys } from '../src/cli/keys.js';
import { ChatLog } from '../src/cli/log.js';
import { appProgram, readArgs, UsageError } from '../src/cli/run.js';
import { clean, cut, split, widthOf, wrap } from '../src/cli/text.js';

// eslint-disable-next-line no-control-regex
const bare = (list) => list.map((line) => line.replace(/\x1b\[[0-9;]*m/g, ''));
const folder = () => mkdtempSync(path.join(tmpdir(), 'cli-'));

test('reads what was typed after "brandy"', () => {
  assert.equal(readArgs(['fix', 'the', 'page']).task, 'fix the page');
  assert.equal(readArgs(['chats']).job, 'chats');
  assert.equal(readArgs(['open', 'the', 'file']).task, 'open the file');
  const read = readArgs(['-p', '--brand=Harbor Coffee', '--agent', 'Copywriter', '--', '--not-a-flag']);
  assert.deepEqual([read.print, read.brand, read.agent, read.task], [true, 'Harbor Coffee', 'Copywriter', '--not-a-flag']);
  assert.throws(() => readArgs(['--nope']), UsageError);
  assert.throws(() => readArgs(['--brand']), UsageError);
});

test('finds the app around its own program', () => {
  assert.equal(appProgram('/x/resources/bin/brandy-tools', 'linux'), '/x/Brandy Agents');
  assert.equal(appProgram('/x/B.app/Contents/Resources/bin/brandy-tools', 'darwin'), '/x/B.app/Contents/MacOS/Brandy Agents');
});

test('nothing that an agent writes can steer the terminal', () => {
  assert.equal(clean('a\x1b]0;title\x07b\x9b2J\rc\u202e'), 'a]0;titleb2J\nc');
});

test('lines break between words and count wide letters', () => {
  assert.deepEqual(wrap('one two three', 8, '  '), ['one two', '  three']);
  assert.ok(wrap('x'.repeat(50), 20).every((line) => widthOf(line) <= 20));
  assert.equal(widthOf('日本'), 4);
  assert.equal(widthOf('👩‍👩‍👧'), 2);
  assert.equal(cut('a long line', 6), 'a lon…');
});

test('keys, pasted text and a lone Esc', async () => {
  const seen = [];
  const read = readKeys((name) => seen.push(name), (text, pasted) => seen.push(pasted ? { pasted: text } : text));
  read('hé');
  read('\r\x1b[A\x1b[1;5D\x7f');
  read('\x1b[200~one\r\ntwo\x1b[201~');
  read('\x1b[');
  read('B');
  read('\x1bz');
  read('\x1b');
  await sleep(80);
  assert.deepEqual(seen, ['hé', 'enter', 'up', 'word-left', 'backspace', { pasted: 'one\ntwo' }, 'down', 'escape', 'z', 'escape']);
});

test('the box moves between lines and remembers', () => {
  const box = new Editor(split);
  box.insert('first line');
  box.key('newline');
  box.insert('two');
  box.key('up');
  assert.equal(box.at, 3);
  box.key('cut-start');
  assert.equal(box.text, 'st line\ntwo');
  box.take();
  box.insert('draft');
  box.key('up');
  assert.equal(box.text, 'st line\ntwo');
  box.key('end');
  box.key('down');
  box.key('down');
  assert.equal(box.text, 'draft');
});

test('writes each part of an answer once', () => {
  const log = new ChatLog(60);
  log.take({ from: 0, items: [{ kind: 'user', text: 'hi' }, { kind: 'text', text: 'One\nTw' }] });
  assert.deepEqual(bare(log.ready(false)), ['', '› hi', '', '● One']);
  assert.deepEqual(bare(log.unfinished()), ['  Tw']);
  log.take({ from: 1, items: [{ kind: 'text', text: 'One\nTwo' }, { kind: 'step', id: '1', ask: 'read it', did: 'Read it', state: 'doing' }] });
  assert.deepEqual(bare(log.ready(false)), ['  Two']);
  log.take({ from: 2, items: [{ kind: 'step', id: '1', ask: 'read it', did: 'Read it', state: 'done' }] });
  assert.deepEqual(bare(log.ready(true)), ['  ✓ Read it']);
  assert.deepEqual(log.ready(true), []);
  // The app starts over with fewer things after a restart.
  log.take({ from: 0, items: [{ kind: 'note', text: 'new' }] });
  log.take({ from: 1, items: [{ kind: 'note', text: 'next' }] });
  assert.deepEqual(bare(log.ready(true)), ['  ! next']);
});

test('messages arrive whole, however they were cut', () => {
  const seen = [];
  const read = lines((message) => seen.push(message));
  read('{"a":1}\n{"b"');
  read(':2}\n');
  assert.deepEqual(seen, [{ a: 1 }, { b: 2 }]);
});

test('finds the folder of the app and its note', () => {
  const dir = folder();
  assert.equal(readRecord(dir)?.exe, undefined);
  mkdirSync(path.join(dir, 'brandy'));
  writeFileSync(path.join(dir, 'brandy', 'outside.json'), '{"exe":"/x","version":"1"}');
  assert.equal(readRecord(dir).exe, '/x');
  assert.equal(configDirOf({ BRANDY_CONFIG_DIR: dir }), dir);
});

test('finds VS Code on Windows, but no editor that only calls itself "code"', () => {
  const home = folder();
  const make = (...parts) => {
    const file = path.join(home, ...parts);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '');
  };
  make('other', 'bin', 'code.cmd');
  make('other', 'Cursor.exe');
  const look = () => findEditors({ env: { LOCALAPPDATA: `${home}/local`, PATH: `${home}/other/bin` }, platform: 'win32', home });
  assert.deepEqual(look(), []);
  make('local', 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd');
  assert.deepEqual(look().map(({ name }) => name), ['VS Code']);
});

test('knows which version VS Code has', () => {
  const extensions = folder();
  assert.equal(installedVersion({ extensions }), null);
  writeFileSync(path.join(extensions, 'extensions.json'), JSON.stringify([{ identifier: { id: 'Brandilite.brandy-agents' }, version: '0.1.0' }]));
  assert.equal(installedVersion({ extensions }), '0.1.0');
});

test('packs files the way VS Code reads them', () => {
  const file = zip([['a/b.txt', Buffer.from('hello')]]);
  assert.equal(file.readUInt32LE(0), 0x04034b50);
  assert.equal(file.readUInt32LE(file.length - 22), 0x06054b50);
});

test('folders are the same with and without a slash at the end', () => {
  assert.ok(sameFolder('/a/b/', '/a/b'));
  assert.ok(!sameFolder('/a/b', '/a/c'));
});

test('the extension holds what its package.json names', () => {
  const root = new URL('../../vscode-extension/', import.meta.url);
  const about = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  for (const file of [about.main, about.icon]) assert.ok(readFileSync(new URL(file, root)).length > 0);
});
