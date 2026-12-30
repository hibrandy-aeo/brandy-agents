import { expect, it } from 'vitest';
import type { AcpChatSessionSnapshot } from '../../../acp/chatSessionStore';
import type { Ask, Brand, Project } from '../../../brandy/api';
import { ChatState } from '../../../types/chatState';
import type { Message } from '../../../types/message';
import { placeOf } from './place';
import { changedFrom, viewOf } from './view';

const brand = (name: string, dir: string) => ({ id: name, name, dir }) as unknown as Brand;
const [harbor, north] = [
  brand('Harbor Coffee', 'C:\\Work\\Harbor'),
  brand('North', 'C:\\Work\\North'),
];
const site = { id: 'p', name: 'Site', dir: 'C:\\Work\\Harbor\\site' } as unknown as Project;
const all = { brands: [harbor, north], projects: [site], current: north };

it('finds the brand that a folder belongs to', () => {
  expect(placeOf('c:\\work\\harbor', '', all)).toMatchObject({ brand: harbor, knowsIt: true });
  expect(placeOf('C:\\Work\\Harbor\\texts', '', all)).toMatchObject({
    brand: harbor,
    knowsIt: false,
  });
  expect(placeOf('C:\\Work\\Harbor\\site\\src', '', all).project).toBe(site);
  expect(placeOf('C:\\Work\\Harbor2', '', all).brand).toBe(north);
});

it('takes the brand that was named, or says which ones there are', () => {
  expect(placeOf('C:\\Work\\North', 'harbor coffee', all).brand).toBe(harbor);
  expect(() => placeOf('C:\\x', 'Nobody', all)).toThrow('Harbor Coffee, North');
});

let id = 0;
const message = (role: 'user' | 'assistant', content: unknown[]) =>
  ({
    id: String(++id),
    role,
    created: id,
    content,
    metadata: { userVisible: true, agentVisible: true },
  }) as unknown as Message;
const text = (words: string) => ({ type: 'text', text: words });
const chat = (messages: Message[], chatState = ChatState.Idle) =>
  ({ messages, chatState }) as unknown as AcpChatSessionSnapshot;

it('shows what was said, and whether the agent works', () => {
  const messages = [message('user', [text('Hello')]), message('assistant', [text('Hi there')])];
  expect(viewOf(chat(messages)).items).toEqual([
    { kind: 'user', text: 'Hello' },
    { kind: 'text', text: 'Hi there' },
  ]);
  expect(viewOf(chat(messages)).state).toBe('idle');
  expect(viewOf(chat(messages, ChatState.Streaming))).toMatchObject({
    state: 'working',
    doing: 'Writing',
  });
});

it('waits while the guardrails ask', () => {
  const ask: Ask = {
    id: 'a',
    sessionId: 's',
    source: '',
    tool: 'shell',
    kind: 'delete',
    input: { command: 'rm -rf x' },
    at: '',
    until: 0,
  };
  const view = viewOf(chat([message('user', [text('Clean up')])], ChatState.Streaming), [ask]);
  expect(view.state).toBe('waiting');
  expect(view.asks[0]).toMatchObject({ kind: 'ok', id: 'guard:a', always: false });
});

it('sends only what changed', () => {
  const [one, two] = [
    { kind: 'text', text: 'a' },
    { kind: 'text', text: 'b' },
  ] as const;
  expect(changedFrom([one], [one, two])).toBe(1);
  expect(changedFrom([one, two], [one])).toBe(1);
  expect(changedFrom([one], [two])).toBe(0);
});
