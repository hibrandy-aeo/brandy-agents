import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountState } from '../../../brandy/api';
import { isAnyBusy } from '../threads/status';
import { isRunning } from '../workflows/store';
import { countQuestion, useQuestion } from './account';

vi.mock('../threads/status', () => ({ isAnyBusy: vi.fn() }));
vi.mock('../workflows/store', () => ({ isRunning: vi.fn() }));

const finish = async () => {
  await act(async () => {
    void countQuestion('a');
    await vi.advanceTimersByTimeAsync(6000);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(isAnyBusy).mockReturnValue(false);
  vi.mocked(isRunning).mockResolvedValue(false);
  vi.mocked(window.electron.brandy.account.look).mockResolvedValue({
    open: true,
    step: 'out',
  } as AccountState);
});
afterEach(() => vi.useRealTimers());

it('asks for an account after a few answers, but never in the middle of a job', async () => {
  const { result } = renderHook(useQuestion);
  await finish();
  await finish();
  expect(result.current).toBeNull();

  vi.mocked(isRunning).mockResolvedValue(true);
  await finish();
  expect(result.current).toBeNull();

  vi.mocked(isRunning).mockResolvedValue(false);
  vi.mocked(isAnyBusy).mockReturnValue(true);
  await finish();
  expect(result.current).toBeNull();

  vi.mocked(isAnyBusy).mockReturnValue(false);
  await finish();
  expect(result.current?.title).toBe('Create your free Brandy account');
});
