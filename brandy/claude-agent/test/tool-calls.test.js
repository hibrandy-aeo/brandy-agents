import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ToolCalls } from '../src/tool-calls.js';

const update = (toolCallId, toolName, fields) => ({
  method: 'session/update',
  params: { sessionId: 's', update: { toolCallId, _meta: { claudeCode: { toolName } }, ...fields } },
});
const begins = (id, name) => update(id, name, { sessionUpdate: 'tool_call', title: 'Terminal', rawInput: {}, status: 'pending' });
const goesOn = (id, name, fields) => update(id, name, { sessionUpdate: 'tool_call_update', ...fields });
const run = (...messages) => {
  const calls = new ToolCalls();
  return messages.flatMap((message) => calls.pass(message));
};
const seen = (messages) => messages.map(({ params: { update: u } }) => [u.sessionUpdate, u.title, u.rawInput]);

test('a call reaches the engine once Claude has written what it wants to do', () => {
  const input = { command: 'ls' };
  assert.deepEqual(seen(run(begins('a', 'Bash'))), []);
  assert.deepEqual(seen(run(begins('a', 'Bash'), goesOn('a', 'Bash', { rawInput: input, title: 'ls' }))), [
    ['tool_call', 'shell', input],
  ]);
});

test('a call without input goes on when it has run', () => {
  const name = 'mcp__threads__list_threads';
  const done = { status: 'completed', rawOutput: 'None' };
  assert.deepEqual(seen(run(begins('a', name), goesOn('a', name, done))), [
    ['tool_call', 'threads__list_threads', {}],
    ['tool_call_update', undefined, undefined],
  ]);
});

test('a question for the user names the tool as the app knows it, after the call itself', () => {
  const rawInput = { file_path: '/tmp/a.md' };
  const asks = {
    id: 1,
    method: 'session/request_permission',
    params: { toolCall: { toolCallId: 'a', title: 'Write a.md', rawInput, _meta: { claudeCode: { toolName: 'Write' } } } },
  };
  const [call, question] = run(begins('a', 'Write'), asks);
  assert.deepEqual(call.params.update.rawInput, rawInput);
  assert.equal(call.params.update.title, 'write');
  assert.equal(question.params.toolCall.title, 'write');
  assert.equal(question.id, 1);
});

test('a question names the tool as the app does, and leaves the words around it to the app', () => {
  const rawInput = { command: 'ls', description: 'List files' };
  const content = [{ type: 'content', content: { type: 'text', text: 'List files' } }];
  const [{ params }] = run({
    id: 1,
    method: 'session/request_permission',
    params: { toolCall: { toolCallId: 'a', name: 'Bash', title: 'ls', rawInput, content } },
  });
  assert.equal(params.toolCall.title, 'shell');
  assert.deepEqual(params.toolCall.rawInput, rawInput);
  assert.equal(params.toolCall.content, undefined);
});

test('names and guides of Claude Code read like those of the app', () => {
  const [call] = run(begins('a', 'Skill'), goesOn('a', 'Skill', { rawInput: { skill: 'brandy:seo-audit' } }));
  assert.equal(call.params.update.title, 'load_skill');
  assert.deepEqual(call.params.update.rawInput, { skill: 'seo-audit' });
  const [helper] = run(begins('b', 'Agent'), goesOn('b', 'Agent', { rawInput: { subagent_type: 'brandy:seo-specialist', prompt: 'x' } }));
  assert.equal(helper.params.update.title, 'delegate');
  assert.deepEqual(helper.params.update.rawInput, { subagent_type: 'seo-specialist', prompt: 'x' });
});

test('calls that run side by side stay apart, and other messages pass unchanged', () => {
  const text = { method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk' } } };
  const answer = { id: 4, result: { stopReason: 'end_turn' } };
  const passed = run(
    begins('a', 'Read'),
    begins('b', 'Read'),
    text,
    goesOn('b', 'Read', { rawInput: { file_path: 'b' } }),
    goesOn('a', 'Read', { rawInput: { file_path: 'a' } }),
    answer
  );
  assert.equal(passed[0], text);
  assert.deepEqual(passed.slice(1, 3).map(({ params }) => params.update.toolCallId), ['b', 'a']);
  assert.equal(passed[3], answer);
});

test('summing up the chat shows while it runs, not when it is over', () => {
  const messages = run(begins('a', 'compact'), goesOn('a', 'compact', { status: 'completed' }));
  assert.deepEqual(seen(messages.slice(0, 1)), [['tool_call', 'sum_up_chat', {}]]);
  assert.deepEqual(seen(run(begins('a', 'compact'))).length, 1);
});

test('a connected tool that is out of reach is no part of the answer', () => {
  const says = (text) => ({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
  const answer = says('Your post is ready.');
  const notices = ['> **MCP server "notion" failed to start:** Run /mcp.', '> **2 MCP servers failed to start:** The tools of "a" and "b" are unavailable.'];
  assert.deepEqual(run(...notices.map((text) => says(`\n\n${text}\n\n`)), answer), [answer]);
});
