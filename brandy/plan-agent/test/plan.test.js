import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { settledFile, trustedFile } from '../src/guard.js';
import { Plan } from '../src/plan.js';

const OPTIONS = [
  { optionId: 'a', kind: 'allow_once' },
  { optionId: 'z', kind: 'allow_always' },
  { optionId: 'r', kind: 'reject_once' },
];
const SESSION = {
  sessionId: 's',
  modes: { currentModeId: 'yolo' },
  models: { availableModels: [{ modelId: 'm', _meta: { totalContextTokens: 1000 } }] },
  configOptions: [{ id: 'model', category: 'model' }, { id: 'mode', category: 'mode' }],
};

/** `says` is how the program answers what it is asked. */
function start(kind = 'grok', says = {}) {
  const [toEngine, toProgram] = [[], []];
  const plan = new Plan(kind, mkdtempSync(path.join(tmpdir(), 'plan-')), undefined, {
    out: (message) => toEngine.push(message),
    on: (message) => {
      toProgram.push(message);
      const answer = { initialize: { result: { authMethods: [{ id: 'cached_token' }] } }, authenticate: { result: {} }, 'session/new': { result: SESSION }, ...says }[message.method];
      if (message.id && answer) queueMicrotask(() => plan.fromProgram({ jsonrpc: '2.0', id: message.id, ...answer }));
    },
    waitMs: 20,
  });
  return { plan, toEngine, toProgram };
}

async function open(started) {
  await started.plan.fromEngine({ id: 1, method: 'initialize', params: {} });
  await started.plan.fromEngine({ id: 2, method: 'session/new', params: { cwd: tmpdir(), mcpServers: [] } });
  return started;
}

test('a chat opens signed in, with our instructions and without the modes of the program', async () => {
  const { plan, toEngine, toProgram } = await open(start());
  assert.deepEqual(toProgram.map(({ method }) => method), ['initialize', 'authenticate', 'session/new']);
  assert.match(toProgram[2].params._meta.systemPromptOverride, /marketing/);
  assert.equal(toEngine[1].result.modes, undefined);
  assert.deepEqual(toEngine[1].result.configOptions.map(({ id }) => id), ['model']);
  plan.close();
});

test('a chat without a sign-in says what to do', async () => {
  const { plan, toEngine } = await open(start('gemini', { 'session/new': { error: { code: -32000, message: 'no' } } }));
  assert.match(toEngine[1].error.message, /connect this plan again/);
  plan.close();
});

test('the engine asks the user, unless our check settled the call', async () => {
  const { plan, toEngine, toProgram } = start();
  const ask = (id) =>
    plan.fromProgram({ id, method: 'session/request_permission', params: { options: OPTIONS, toolCall: { toolCallId: `call-${id}`, title: 'run_terminal_command', rawInput: { command: 'ls' } } } });
  mkdirSync(path.join(plan.dir, 'settled'));
  writeFileSync(settledFile(plan.dir, 'call-7'), '');
  ask(7);
  assert.equal(toEngine.length, 0);
  assert.equal(toProgram.pop().result.outcome.optionId, 'a');

  ask(8);
  assert.equal(toEngine[0].params.toolCall.title, 'shell');
  await plan.fromEngine({ id: 8, result: { outcome: { outcome: 'selected', optionId: 'always' } } });
  assert.equal(toProgram.pop().result.outcome.optionId, 'a');
  assert.deepEqual(JSON.parse(readFileSync(trustedFile(plan.dir), 'utf8')), ['Bash ls']);

  ask(9);
  await plan.fromEngine({ id: 9, result: { outcome: { outcome: 'selected', optionId: 'no' } } });
  assert.equal(toProgram.pop().result.outcome.optionId, 'r');
  plan.close();
});

test('the engine hears how full the chat is, and of no command that switches the questions off', async () => {
  const { plan, toEngine } = await open(start());
  toEngine.length = 0;
  const update = { sessionUpdate: 'available_commands_update', availableCommands: [{ name: 'compact' }, { name: 'always-approve' }] };
  plan.fromProgram({ method: 'session/update', params: { sessionId: 's', _meta: { totalTokens: 250 }, update } });
  assert.deepEqual(toEngine[0].params.update, { sessionUpdate: 'usage_update', used: 250, size: 1000 });
  assert.deepEqual(toEngine[1].params.update.availableCommands, [{ name: 'compact' }]);
  plan.close();
});
