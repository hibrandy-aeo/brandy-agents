import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { decide, settledFile, trustedFile, trustKey } from '../src/guard.js';
import { shareSkills } from '../src/place.js';

function place() {
  const configDir = mkdtempSync(path.join(tmpdir(), 'plan-guard-'));
  const dir = path.join(configDir, 'chat');
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'job'), '20261229_1');
  writeFileSync(path.join(dir, 'folder'), path.join(configDir, 'work'));
  return { configDir, dir };
}

const grok = (toolName, toolInput) => ({ toolName, toolInput, toolUseId: 'call-1' });
const gemini = (name, args) => ({ toolCall: { id: 'call-1', name, args } });

test('a command is asked about, and settled once the user always allows it', async () => {
  const here = place();
  const call = grok('run_terminal_command', { command: 'python3 sums.py' });
  assert.equal((await decide('grok', call, here)).decision, 'ask');
  assert.equal(existsSync(settledFile(here.dir, 'call-1')), false);
  writeFileSync(trustedFile(here.dir), JSON.stringify([trustKey({ name: 'Bash', input: { command: 'python3 sums.py' } })]));
  assert.equal((await decide('grok', call, here)).decision, 'allow');
  assert.equal(existsSync(settledFile(here.dir, 'call-1')), true);
  assert.equal((await decide('grok', grok('run_terminal_command', { command: 'python3 other.py' }), here)).decision, 'ask');
});

test('tools that the app does not know are refused, and so is work in the background', async () => {
  const here = place();
  for (const [kind, call] of [
    ['grok', grok('scheduler_create', {})],
    ['grok', grok('toString', {})],
    ['grok', grok('run_terminal_command', { command: 'ls', is_background: true })],
    ['gemini', gemini('schedule', {})],
    ['gemini', gemini('invoke_subagent', {})],
    ['gemini', gemini('run_command', { CommandLine: 'ls', IsDaemon: true })],
  ])
    assert.equal((await decide(kind, call, here)).decision, 'deny', JSON.stringify(call));
});

test('the sign-ins of the plans are closed to agents, their guides are not', async () => {
  const here = place();
  const read = async (...parts) => (await decide('grok', grok('read_file', { target_file: path.join(here.configDir, 'brandy', 'plans', ...parts) }), here)).decision;
  assert.equal(await read('grok', 'auth.json'), 'deny');
  assert.equal(await read('gemini.json'), 'deny');
  assert.equal(await read('gemini', 'antigravity-cli', 'token'), 'deny');
  assert.notEqual(await read('grok', 'skills', 'build-page', 'SKILL.md'), 'deny');
  assert.notEqual(await read('gemini', 'config', 'skills', 'build-page', 'SKILL.md'), 'deny');
});

test('guides that are gone in the app go away for the program too', () => {
  const { configDir } = place();
  const target = path.join(configDir, 'brandy', 'plans', 'grok', 'skills');
  const guide = (folder, name, text) => {
    mkdirSync(path.join(folder, name), { recursive: true });
    writeFileSync(path.join(folder, name, 'SKILL.md'), text);
  };
  guide(path.join(configDir, 'skills'), 'one', 'First');
  guide(target, 'old', 'Gone');
  shareSkills(configDir, target);
  assert.equal(readFileSync(path.join(target, 'one', 'SKILL.md'), 'utf8'), 'First');
  assert.equal(existsSync(path.join(target, 'old')), false);
});
