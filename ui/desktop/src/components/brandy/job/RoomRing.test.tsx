import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { getContextReport, type ContextReport } from '../../../acp/contextReport';
import type { ChatGptUseState, ClaudeGauge } from '../../../brandy/api';
import { RoomRing } from './RoomRing';

vi.mock('../../../acp/contextReport', () => ({ getContextReport: vi.fn() }));
vi.mock('../usage/usage', async (original) => ({
  ...(await original<typeof import('../usage/usage')>()),
  useUsage: () => ({
    since: 1,
    chats: [
      { id: 'a', tokens: { input: 1000, output: 500, cache: 500 }, files: [] },
      { id: 'b', tokens: { input: 6000, output: 0, cache: 0 }, files: [] },
    ],
  }),
  useUsedChats: () => [
    { id: 'b', title: 'Spring plan', state: 'idle', used: 6000, made: '' },
    { id: 'a', title: 'Main chat of Moss', used: 2000, made: '' },
  ],
}));
vi.mock('../threads/useThreads', () => ({
  useEveryThread: () => ({ threads: [{ id: 'a', title: 'Write the ads' }] }),
}));
vi.mock('../threads/useWork', () => ({ useWork: () => ({ state: 'idle', line: 'Done' }) }));

const onSumUp = vi.fn();
const ring = (props: Partial<ComponentProps<typeof RoomRing>>) =>
  render(
    <MemoryRouter>
      <RoomRing
        sessionId="a"
        main={false}
        provider="claude-acp"
        model="opus"
        used={200}
        limit={1000}
        busy={false}
        onSumUp={onSumUp}
        {...props}
      />
    </MemoryRouter>
  );

async function open(gauge: ClaudeGauge, main = false) {
  Object.assign(window.electron.brandy, {
    claude: {
      gauge: async () => gauge,
      state: async () => ({ step: 'in', plan: 'max' }),
      onChange: () => () => {},
    },
  });
  ring({ main });
  await userEvent.click(await screen.findByRole('button', { name: /^Usage/ }));
}
const sumUp = () => screen.getByRole('button', { name: 'Sum it up now' });

beforeEach(() => vi.clearAllMocks());

it('shows the thread, what Claude says about the plan, and sums up', async () => {
  const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
  await open({
    room: { used: 48_000, size: 200_000 },
    limits: [{ name: '5-hour limit', used: 32.5, resetsAt }],
  });
  expect(screen.getByText('Write the ads')).toBeVisible();
  expect(screen.getByText('2K tokens')).toBeVisible();
  expect(screen.getByText('24%')).toBeVisible();
  expect(screen.getByText('33%')).toBeVisible();
  expect(screen.getByText(/^Resets at/)).toBeVisible();
  expect(screen.queryByText('Spring plan')).toBeNull();
  expect(getContextReport).not.toHaveBeenCalled();
  await userEvent.click(sumUp());
  expect(onSumUp).toHaveBeenCalled();
});

it('lists the threads that use the most in the main chat, without a dialog over the app', async () => {
  await open({ room: null, limits: [] }, true);
  expect(screen.getByText('share of 8K tokens')).toBeVisible();
  expect(screen.getByRole('button', { name: /Spring plan/ })).toHaveTextContent('6K · 75%');
  expect(document.querySelector('.b-over')).toBeNull();
});

it('shows what fills a chat, and warns before the ChatGPT plan runs out', async () => {
  vi.mocked(getContextReport).mockResolvedValue({
    model: { provider: 'chatgpt_plan', contextLimit: 1000 },
    segments: [{ category: 'messages', tokenCount: 200 }],
  } as unknown as ContextReport);
  const limits = [
    { name: '5-hour limit', used: 86 },
    { name: 'Weekly limit', used: 20 },
  ];
  const use = vi.fn(async (): Promise<ChatGptUseState> => ({ steps: 42, here: 12, limits }));
  Object.assign(window.electron.brandy, { chatgpt: { use } });
  ring({ provider: 'chatgpt_plan', model: 'gpt-6.3-astra' });
  await userEvent.click(await screen.findByRole('button', { name: '86% of 5-hour limit' }));
  expect(await screen.findByText('Conversation')).toBeVisible();
  expect(use).toHaveBeenCalledWith('a');
  expect(screen.getByText(/With a lighter model, your limit lasts longer/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Manage usage' })).toBeVisible();
});

it('says when the numbers come, while there are none', async () => {
  await open({ room: null, limits: [] });
  expect(screen.getByText(/how much is used with its next answer/)).toBeVisible();
  expect(sumUp()).toBeDisabled();
});
