import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { addUp, Ram, type RunningProgram } from '../ram';

const program = (
  id: number,
  parent: number,
  bytes: number,
  name: string,
  started = id
): RunningProgram => ({ id, parent, bytes, started, name });

describe('what the app uses', () => {
  it('adds up the app and everything it started, by what it is for', () => {
    const programs = [
      program(1, 0, 1000, 'explorer.exe'),
      program(10, 1, 100, 'Brandy Agents.exe'),
      program(11, 10, 50, 'Brandy Agents.exe'),
      program(12, 10, 40, 'goose.exe'),
      program(13, 12, 7, 'brandy-tools.exe'),
      program(14, 13, 300, 'claude.exe'),
      program(15, 14, 3, 'node.exe'),
      program(16, 10, 5000, 'llama-server.exe'),
      program(17, 1, 9999, 'chrome.exe'),
    ];
    expect(addUp(programs, 10)).toEqual({ app: 150, chats: 47, claude: 303, model: 5000 });
  });

  it('does not count a program that only has the old number of one of ours', () => {
    const programs = [program(10, 1, 100, 'Brandy Agents.exe'), program(20, 10, 9, 'old.exe', 5)];
    expect(addUp(programs, 10).app).toBe(100);
  });

  it.skipIf(process.platform === 'win32')('finds itself among the running programs', async () => {
    const use = await new Ram('/nowhere', () => ({ total: 1, free: 1 })).use();
    expect(use.app).toBeGreaterThan(10_000_000);
  });
});

describe('how soon memory is given back', () => {
  let folder: string;
  let free: number;
  let ram: Ram;
  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ram-'));
    free = 0.5;
    ram = new Ram(folder, () => ({ total: 1, free }));
  });

  it('takes its time while there is enough', () => {
    expect(ram.isTight()).toBe(false);
    expect(ram.modelRestsAfter()).toBe(15 * 60_000);
  });

  it('is quicker when the computer runs low', () => {
    free = 0.05;
    expect(ram.isTight()).toBe(true);
    expect(ram.modelRestsAfter()).toBe(5 * 60_000);
  });

  it('is always quick when the user wants to save memory', () => {
    ram.setSaves(true);
    expect(new Ram(folder, () => ({ total: 1, free })).saves()).toBe(true);
    expect(ram.isTight()).toBe(true);
    expect(ram.modelRestsAfter()).toBe(60_000);
  });
});
