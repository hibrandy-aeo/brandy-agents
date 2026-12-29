import { expect, it, vi } from 'vitest';
import { acpChatSessionActions, acpChatSessionStore } from '../../acp/chatSessionStore';
import type { Session } from '../../types/session';
import { createUserMessage } from '../../types/message';
import { askForText } from './askOnce';

vi.mock('../../acp/recipe', () => ({ encodeRecipe: async () => '' }));
vi.mock('../../utils/workingDir', () => ({ getEffectiveWorkingDir: async () => '/tea' }));
vi.mock('../../acp/sessions', () => ({
  acpDeleteSession: vi.fn(async () => {}),
  hiddenSessions: new Set(),
}));
vi.mock('../../acp/chatSessionController', () => ({
  acpChatSessionController: {
    createSession: async () => ({ id: 'today_1' }) as Session,
    submitMessage: async (
      id: string,
      _message: unknown,
      { onFinish }: { onFinish: (outcome: { status: string }) => void }
    ) => {
      acpChatSessionActions.setMessages(id, [
        { ...createUserMessage('{"name":"Tea"}'), role: 'assistant' },
      ]);
      onFinish({ status: 'completed' });
    },
  },
}));

it('leaves nothing of its chat behind, because the next new chat gets the same id', async () => {
  expect(await askForText('You read websites.', 'Read this')).toBe('{"name":"Tea"}');
  await vi.waitFor(() => expect(acpChatSessionStore.getSnapshot('today_1')).toBeUndefined());
});
