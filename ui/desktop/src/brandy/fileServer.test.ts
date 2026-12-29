import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({ protocol: {} }));

import { fileAddress, fileOfAddress } from './fileAddress';
import { answerFile, readRange } from './fileServer';
import { assertInFolders } from './files';

let dir: string;
const allow = (file: string) => assertInFolders(file, [{ dir }]);
const ask = (file: string, range?: string) =>
  answerFile(
    new globalThis.Request(fileAddress(file, 5), { headers: range ? { range } : {} }),
    allow
  );

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-files-'));
  fs.writeFileSync(path.join(dir, 'Reel 50% off.mp4'), '0123456789');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'secret');
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('files for the window', () => {
  it('keeps every sign of a path in its address', () => {
    for (const file of ['C:\\Brands\\Acme & Co\\50% #1.png', '/home/a b/ü?.png']) {
      expect(fileOfAddress(fileAddress(file, 12.7))).toBe(file);
    }
  });

  it('gives a whole file and says that parts are fine', async () => {
    const answer = await ask(path.join(dir, 'Reel 50% off.mp4'));
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('video/mp4');
    expect(answer.headers.get('accept-ranges')).toBe('bytes');
    expect(await answer.text()).toBe('0123456789');
  });

  it('gives a part of a video, so that it can be moved through', async () => {
    const answer = await ask(path.join(dir, 'Reel 50% off.mp4'), 'bytes=2-4');
    expect(answer.status).toBe(206);
    expect(answer.headers.get('content-range')).toBe('bytes 2-4/10');
    expect(await answer.text()).toBe('234');
  });

  it('reads open ranges', () => {
    expect(readRange('bytes=4-', 10)).toEqual({ start: 4, end: 9 });
    expect(readRange('bytes=-3', 10)).toEqual({ start: 7, end: 9 });
    expect(readRange('bytes=0-99', 10)).toEqual({ start: 0, end: 9 });
    expect(readRange('bytes=20-', 10)).toBeNull();
    expect(readRange(null, 10)).toBeNull();
  });

  it('refuses files outside the folders and files that are not media', async () => {
    expect((await ask(path.join(os.tmpdir(), 'nothing.png'))).status).toBe(404);
    expect((await ask(path.join(dir, 'notes.txt'))).status).toBe(415);
  });
});
