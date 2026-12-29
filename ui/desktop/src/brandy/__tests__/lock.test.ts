import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HelloAnswer } from '../hello';
import { AppLock } from '../lock';

let dir: string;
let answer: HelloAnswer;
let idle: number;
let asked: string[];
const make = () =>
  new AppLock(
    dir,
    {
      isThere: async () => answer !== 'missing',
      ask: async (_window, message) => {
        asked.push(message);
        return answer;
      },
    },
    () => idle,
    () => {}
  );

beforeEach(() => {
  vi.useFakeTimers();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-lock-'));
  answer = 'yes';
  idle = 0;
  asked = [];
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('the app lock', () => {
  it('is off until the user turns it on, and then holds at the next start', async () => {
    const lock = make();
    lock.lock();
    expect(lock.state().locked).toBe(false);
    await lock.change({ on: true, after: 5 }, 1n);
    expect(lock.state()).toMatchObject({ on: true, after: 5, locked: false });
    const next = make();
    expect(next.state().locked).toBe(true);
    expect((await next.unlock(1n)).locked).toBe(false);
  });

  it('stays locked after a no, and asks once for two windows', async () => {
    await make().change({ on: true, after: 5 }, 1n);
    const lock = make();
    answer = 'no';
    asked = [];
    const both = await Promise.all([lock.unlock(1n), lock.unlock(2n)]);
    expect(both.map(({ locked }) => locked)).toEqual([true, true]);
    expect(asked).toHaveLength(1);
  });

  it('needs the user to turn it off', async () => {
    const lock = make();
    await lock.change({ on: true, after: 5 }, 1n);
    answer = 'no';
    expect((await lock.change({ on: false, after: 5 }, 1n)).on).toBe(true);
  });

  it('locks after a while without the user', async () => {
    const lock = make();
    await lock.change({ on: true, after: 1 }, 1n);
    idle = 30;
    vi.advanceTimersByTime(20_000);
    expect(lock.state().locked).toBe(false);
    idle = 61;
    vi.advanceTimersByTime(20_000);
    expect(lock.state().locked).toBe(true);
  });

  it('lets the user in when Windows Hello is gone, and turns itself off', async () => {
    await make().change({ on: true, after: 5 }, 1n);
    const lock = make();
    answer = 'missing';
    expect(await lock.unlock(1n)).toMatchObject({ locked: false, on: false, lost: true });
    expect(make().state().locked).toBe(false);
  });
});
