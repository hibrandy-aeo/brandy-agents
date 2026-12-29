import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { restQuiet } from '../../acp/rest';
import { AppEvents } from '../../constants/events';
import { freeMemory, keepMemoryFree } from './quiet';
import { setShownChats } from './threads/status';

vi.mock('../../acp/rest', () => ({ restQuiet: vi.fn(async () => 0) }));

vi.mock('./workflows/store', async (original) => ({
  ...(await original<object>()),
  noteThread: async () => {},
}));

const ram = window.electron.brandy.ram;
const status = (sessionId: string, streamState: string, waiting = false) =>
  window.dispatchEvent(
    new CustomEvent(AppEvents.SESSION_STATUS_UPDATE, {
      detail: { sessionId, streamState, waiting },
    })
  );
const patience = () => vi.mocked(restQuiet).mock.lastCall![0];

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  setShownChats(['shown']);
  status('busy', 'streaming');
  status('asks', 'streaming', true);
  stop = keepMemoryFree();
});
afterEach(() => {
  stop();
  setShownChats([]);
  vi.useRealTimers();
});

it('lets quiet chats rest, the one on screen last', async () => {
  await vi.advanceTimersByTimeAsync(15_000);
  expect(patience()('hidden')).toBe(120_000);
  expect(patience()('shown')).toBe(600_000);
});

it('never closes a chat that works or waits for the user', async () => {
  await vi.advanceTimersByTimeAsync(15_000);
  expect(patience()('busy')).toBe(Infinity);
  expect(patience()('asks')).toBe(Infinity);
});

it('is quicker when the computer is short of memory', async () => {
  vi.mocked(ram.isTight).mockResolvedValueOnce(true);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(patience()('hidden')).toBe(15_000);
  expect(patience()('shown')).toBe(60_000);
});

it('frees all it can when asked to, except what is at work', async () => {
  await freeMemory();
  expect(patience()('shown')).toBe(0);
  expect(patience()('busy')).toBe(Infinity);
  expect(ram.restModel).toHaveBeenCalled();
});
