import { expect, it } from 'vitest';
import { readOnce } from '../reuse';

const SHARED = 'Rules for all.';
const OWN = '\n\nYou are now working as the SEO Specialist. Answer as this specialist.';
const mark = { type: 'ephemeral' };
const here = { mode: 'explicit' };
const ask = (service: string, request: object) =>
  JSON.parse(readOnce(service, JSON.stringify(request), 'app-1'));

it('tells OpenAI where the shared part ends, under one name for all chats', () => {
  const user = { role: 'user', content: [{ type: 'input_text', text: 'Hi' }] };
  const request = {
    model: 'gpt-6.2-sol',
    prompt_cache_key: 'chat-7',
    input: [{ role: 'system', content: [{ type: 'input_text', text: SHARED + OWN }] }, user],
  };
  const sent = ask('openai', request);
  expect(sent.prompt_cache_key).toBe('app-1');
  expect(sent.input).toEqual([
    {
      role: 'system',
      content: [
        { type: 'input_text', text: SHARED, prompt_cache_breakpoint: here },
        { type: 'input_text', text: OWN },
      ],
    },
    user,
  ]);
  expect(ask('openai', { ...request, model: 'gpt-5.4' })).toEqual({
    ...request,
    model: 'gpt-5.4',
    prompt_cache_key: 'app-1',
  });
});

it('moves the mark of the tools to the end of what all agents of Claude share', () => {
  const request = {
    tools: [{ name: 'a' }, { name: 'b', cache_control: mark }],
    system: [{ type: 'text', text: SHARED + OWN, cache_control: mark }],
    messages: [{ role: 'user', content: 'Hi' }],
  };
  expect(ask('anthropic', request)).toEqual({
    ...request,
    tools: [{ name: 'a' }, { name: 'b' }],
    system: [
      { type: 'text', text: SHARED, cache_control: mark },
      { type: 'text', text: OWN, cache_control: mark },
    ],
  });
  const main = { ...request, system: [{ type: 'text', text: SHARED, cache_control: mark }] };
  expect(ask('anthropic', main)).toEqual(main);
});

it('does the same through OpenRouter, in the way each model reads it', () => {
  const user = { role: 'user', content: 'Hi' };
  const claude = {
    model: 'anthropic/claude-x',
    session_id: 'chat-7',
    tools: [{ type: 'function', function: { name: 'a', cache_control: mark } }],
    messages: [
      { role: 'system', content: [{ type: 'text', text: SHARED + OWN, cache_control: mark }] },
      user,
    ],
  };
  const sent = ask('openrouter', claude);
  expect(sent.session_id).toBe('app-1');
  expect(sent.tools).toEqual([{ type: 'function', function: { name: 'a' } }]);
  expect(sent.messages[0].content.map((part: { text: string }) => part.text)).toEqual([
    SHARED,
    OWN,
  ]);

  const messages = [{ role: 'system', content: SHARED + OWN }, user];
  expect(ask('openrouter', { model: 'openai/gpt-6-luna', messages }).messages[0].content).toEqual([
    { type: 'text', text: SHARED, prompt_cache_breakpoint: here },
    { type: 'text', text: OWN },
  ]);
  expect(ask('openrouter', { model: 'google/gemini-x', messages }).messages).toEqual(messages);
});

it('keeps all chats with Grok on one server, and leaves the rest alone', () => {
  const chat = { model: 'grok-x', messages: [{ role: 'user', content: 'Hi' }] };
  expect(ask('xai', chat)).toEqual({ ...chat, prompt_cache_key: 'app-1' });
  expect(ask('google', chat)).toEqual(chat);
  expect(readOnce('openai', '{"input": "A text to count"}', 'app-1')).toBe(
    '{"input": "A text to count"}'
  );
});
