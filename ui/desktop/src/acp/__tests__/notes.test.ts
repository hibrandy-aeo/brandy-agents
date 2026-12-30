import { beforeEach, expect, it, vi } from 'vitest';
import type { Session } from '../../types/session';
import { forgetRole, giveRole, isNoteForAgent, noteForAgent, notesForClaude } from '../notes';

const set = vi.hoisted(() => vi.fn());
vi.mock('../acpConnection', () => ({
  getAcpClient: async () => ({ goose: { sessionSystemPromptSet_unstable: set } }),
}));

const session = (provider_name: string, instructions?: string) =>
  ({ provider_name, ...(instructions && { recipe: { instructions } }) }) as Session;
const texts = (id: string, chat: Session) => notesForClaude(id, chat).map(({ text }) => text);

beforeEach(() => set.mockReset());

it('knows a note for the agent from what the user may see', () => {
  expect(isNoteForAgent(noteForAgent('x'))).toBe(true);
  expect(isNoteForAgent({})).toBe(false);
  expect(isNoteForAgent({ annotations: { audience: ['user', 'assistant'] } })).toBe(false);
});

it('tells Claude the job every time and the instructions once', () => {
  expect(texts('a', session('openai', 'Write'))).toEqual([]);
  const [job, role] = texts('a', session('claude-acp', 'Write'));
  expect(job).toBe('<brandy-job id="a"/>');
  expect(role).toContain('Write');
  expect(texts('a', session('claude-acp', 'Write'))).toHaveLength(1);
  // Another model answered in between, so the next Claude starts without them.
  notesForClaude('a', session('openai', 'Write'));
  expect(texts('a', session('claude-acp', 'Write'))).toHaveLength(2);
});

it('gives a chat its role once', async () => {
  await giveRole('b', 'Lead the team');
  await giveRole('b', 'Lead the team');
  expect(set).toHaveBeenCalledTimes(1);
  expect(texts('b', session('claude-acp'))[1]).toContain('Lead the team');
});

it('tells the role again to a new chat with the id of a deleted one', async () => {
  await giveRole('c', 'Lead the team');
  notesForClaude('c', session('claude-acp'));
  forgetRole('c');
  await giveRole('c', 'Lead the team');
  expect(set).toHaveBeenCalledTimes(2);
  expect(texts('c', session('claude-acp'))).toHaveLength(2);
});
