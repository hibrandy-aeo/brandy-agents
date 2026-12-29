import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checklist, stepsOf } from '../src/checklist.js';
import { offerConnection, toolsThatAreOn } from '../src/connections.js';
import { handle, LEAD, MARKETING } from '../src/server.js';
import { threadsServer } from '../src/team.js';

const call = (server, name, args, session) =>
  handle({ id: 1, method: 'tools/call', params: { name, arguments: args, _meta: session && { 'agent-session-id': session } } }, server).then((reply) => reply.result);

async function appThatAnswers(dir, answer) {
  for (;;) {
    const folder = path.join(dir, 'brandy', 'requests');
    const name = existsSync(folder) && readdirSync(folder).find((file) => file.endsWith('.json'));
    if (name) {
      const request = JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
      writeFileSync(path.join(folder, name.replace('.json', '.answer')), JSON.stringify(answer(request)));
      return request;
    }
    await new Promise((done) => setTimeout(done, 10));
  }
}

test('a thread is started by the app, for the chat that asked', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-team-'));
  const [reply, request] = await Promise.all([
    call(threadsServer(dir), 'start_thread', { title: 'Plan posts', agent: 'Content Writer', task: 'Write five' }, 'main-1'),
    appThatAnswers(dir, () => ({ text: 'Started.', show: { brandyThread: { id: 't1' } } })),
  ]);
  assert.equal(request.session, 'main-1');
  assert.equal(request.tool, 'start_thread');
  assert.deepEqual(request.args, { title: 'Plan posts', agent: 'Content Writer', task: 'Write five' });
  assert.equal(reply.content[0].text, 'Started.');
  assert.deepEqual(reply.structuredContent, { brandyThread: { id: 't1' } });
  assert.deepEqual(readdirSync(path.join(dir, 'brandy', 'requests')), []);
});

test('what the app refuses and an app that is silent both reach the agent', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-team-'));
  const [refused] = await Promise.all([
    call(threadsServer(dir), 'read_thread', { thread: 'x' }, 'main-1'),
    appThatAnswers(dir, () => ({ problem: 'There is no such thread.' })),
  ]);
  assert.equal(refused.isError, true);
  assert.match(refused.content[0].text, /no such thread/);
  const silent = await call(threadsServer(dir, 150), 'list_threads', {}, 'main-1');
  assert.equal(silent.isError, true);
  assert.deepEqual(readdirSync(path.join(dir, 'brandy', 'requests')), []);
});

test('Claude Code gives the job in a file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-team-'));
  process.env.BRANDY_JOB_FILE = path.join(dir, 'job');
  writeFileSync(process.env.BRANDY_JOB_FILE, 'main-2');
  const [, request] = await Promise.all([call(threadsServer(dir), 'list_threads', {}), appThatAnswers(dir, () => ({ text: 'None.' }))]);
  delete process.env.BRANDY_JOB_FILE;
  assert.equal(request.session, 'main-2');
});

test('the checklist takes whatever shape a model sends', () => {
  assert.deepEqual(stepsOf(['Read', ' Write ']), ['Read', 'Write']);
  assert.deepEqual(stepsOf('["Read","Write"]'), ['Read', 'Write']);
  assert.deepEqual(stepsOf('1. Read\n- Write'), ['Read', 'Write']);
  assert.match(checklist.run({ steps: ['Read', 'Write'], done: 1 }), /Now: Write/);
  assert.match(checklist.run({ steps: ['Read', 'Write'], done: 2 }), /every step is done/);
});

test('only tools that can be connected and are not on yet are offered', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-connect-'));
  const before = process.env.BRANDY_CONFIG_DIR;
  process.env.BRANDY_CONFIG_DIR = dir;
  const config = 'GOOSE_MODE: approve\nextensions:\n  fal:\n    enabled: true\n    type: streamable_http\n    name: fal\n  runway:\n    enabled: false\n    name: Runway\n  marketing:\n    enabled: true\n    name: marketing\n';
  writeFileSync(path.join(dir, 'config.yaml'), config);
  assert.deepEqual(toolsThatAreOn(config), ['fal', 'marketing']);
  const { text, show } = offerConnection.run({ services: ['fal', 'runway', 'Nonsense'], why: 'Makes the video.' });
  assert.match(text, /fal is already connected/);
  assert.deepEqual(show, { brandyConnect: { services: ['Runway'], why: 'Makes the video.' } });
  assert.match(offerConnection.run({ services: 'fal', why: 'x' }), /already connected/);
  assert.throws(() => offerConnection.run({ services: ['Nonsense'], why: 'x' }), /These can/);
  process.env.BRANDY_CONFIG_DIR = before;
});

test('Claude Code gets the text, and the card as marked text beside it', async () => {
  const run = () => ({ text: 'Done.', show: { brandyThread: { id: 't1' } } });
  const server = { name: 'x', tools: [{ name: 'go', inputSchema: { required: [] }, run }] };
  const { result } = await handle(
    { id: 1, method: 'tools/call', params: { name: 'go', _meta: { 'claudecode/toolUseId': 'toolu_1' } } },
    server
  );
  assert.deepEqual(result, {
    content: [
      { type: 'text', text: 'Done.' },
      { type: 'text', text: '<brandy-card>{"brandyThread":{"id":"t1"}}</brandy-card>' },
    ],
  });
});

test('an agent in a thread writes to another one with the marketing tools, the main chat does not', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brandy-team-'));
  process.env.BRANDY_CONFIG_DIR = dir;
  const args = { thread: 'Audit', message: 'Which URL?', wait_for_answer: true };
  const [reply, request] = await Promise.all([call(MARKETING, 'write_to_thread', args, 't2'), appThatAnswers(dir, () => ({ text: 'Sent.' }))]);
  assert.equal(request.session, 't2');
  assert.equal(request.tool, 'write_to_thread');
  assert.deepEqual(request.args, args);
  assert.equal(reply.content[0].text, 'Sent.');
  assert.ok(!LEAD.tools.some(({ name }) => name === 'write_to_thread'));
});
