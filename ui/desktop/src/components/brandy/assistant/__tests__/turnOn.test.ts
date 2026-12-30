import { beforeEach, expect, it, vi } from 'vitest';
import type { Assistant } from '../types';
import { turnOn } from '../buddy';

const kept = vi.hoisted(() => ({
  now: {} as Assistant,
  sessions: [] as { id: string; providerId?: string; modelId?: string }[],
}));

vi.mock('../../workflows/store', () => ({
  readAssistant: async () => kept.now,
  changeAssistant: async (next: (now: Assistant) => Assistant) => void (kept.now = next(kept.now)),
  noteThread: vi.fn(),
}));
vi.mock('../../threads/sessions', () => ({ loadSessions: async () => kept.sessions }));
vi.mock('../../../../acp/sessions', () => ({ acpRenameSession: vi.fn() }));
vi.mock('../../../../acp/chatSessionController', () => ({
  acpChatSessionController: { stop: vi.fn() },
}));
vi.mock('../../../../acp/chatSessionStore', () => ({
  acpChatSessionStore: { getSnapshot: () => undefined },
}));

const here = { provider: 'local', model: 'qwen' };

beforeEach(() => {
  kept.now = { on: false, chat: 'c1', notes: [], handOffs: [], desktop: true, briefed: '' };
});

it('goes on with a conversation that runs on the chosen model', async () => {
  kept.sessions = [{ id: 'c1', providerId: 'local', modelId: 'qwen' }];
  await turnOn(here);
  expect(kept.now).toMatchObject({ on: true, chat: 'c1' });
});

it.each([
  ['ran online', [{ id: 'c1', providerId: 'openai', modelId: 'gpt' }]],
  ['ran nobody knows where', []],
])('starts a new one when the old one %s', async (_, sessions) => {
  kept.sessions = sessions;
  await turnOn(here);
  expect(kept.now).toMatchObject({ on: true, chat: '' });
});
