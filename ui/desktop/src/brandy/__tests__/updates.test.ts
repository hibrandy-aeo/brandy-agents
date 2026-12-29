import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Get } from '../fetcher';
import { placeOf, Updates } from '../updates';

const bytes = randomBytes(5000);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const NAME = 'Brandy-Agents-0.5.0-linux-x64.zip';

let root: string;
const at = (name: string) => path.join(root, name);
const saved = () => JSON.parse(fs.readFileSync(at('config/updates.json'), 'utf8'));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-updates-'));
  fs.mkdirSync(at('place'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const release = (change: object = {}) => ({
  version: '0.5.0',
  news: [
    { version: '0.5.0', date: '2027-01-02', items: ['Newest'] },
    { version: '0.4.1', date: '2027-01-01', items: ['In between'] },
    { version: '0.4.0', date: '2026-12-26', items: ['Already here'] },
  ],
  files: { 'linux-x64': { name: NAME, size: bytes.length, sha256 } },
  ...change,
});

function publish(list: unknown = release(), file: Uint8Array = bytes) {
  fs.writeFileSync(at('place/updates.json'), JSON.stringify(list));
  fs.writeFileSync(at(`place/${NAME}`), file);
}

const noWeb: Get = () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED'));

function updatesOf({ version = '0.4.0', get = noWeb, free = 1e12, kind = 'linux-x64' } = {}) {
  const app = { version, kind, folder: at('updates'), file: at('config/updates.json') };
  return new Updates(app, get, undefined, () => free);
}

async function looked(options?: Parameters<typeof updatesOf>[0]) {
  const updates = updatesOf(options);
  await updates.change({ from: at('place') });
  await updates.look();
  return updates;
}

async function fetched(updates: Updates) {
  updates.fetch();
  await vi.waitFor(() => expect(updates.state().coming?.status).not.toBe('running'));
  return updates;
}

describe('where updates come from', () => {
  it('takes a folder and a safe web address, and nothing else', () => {
    expect(placeOf('/srv/new versions')?.href).toBe('file:///srv/new%20versions/');
    expect(placeOf('https://example.com/latest')?.href).toBe('https://example.com/latest/');
    expect(placeOf('http://127.0.0.1:8080')?.href).toBe('http://127.0.0.1:8080/');
    for (const bad of ['', 'http://example.com', 'ftp://example.com', 'downloads']) {
      expect(placeOf(bad)).toBeNull();
    }
  });

  it('looks at the public page unless the user names another place', async () => {
    const get = vi.fn(noWeb);
    const updates = updatesOf({ get });
    await updates.look();
    const page = 'https://github.com/hibrandy-aeo/brandy-agents/releases/latest/download';
    expect(get).toHaveBeenLastCalledWith(`${page}/updates.json`, expect.anything());

    await updates.change({ from: 'https://example.com/ours' });
    await updates.look();
    expect(get).toHaveBeenLastCalledWith(
      'https://example.com/ours/updates.json',
      expect.anything()
    );

    await updates.change({ from: '' });
    expect(updates.state().from).toBe(page);
  });

  it('leaves the copy from the Microsoft Store to the Store', async () => {
    const get = vi.fn(noWeb);
    fs.mkdirSync(at('config'));
    fs.writeFileSync(
      at('config/updates.json'),
      JSON.stringify({ from: 'https://example.com', last: '0.3.0', trying: '0.5.0' })
    );
    fs.mkdirSync(at('updates/0.5.0'), { recursive: true });
    vi.useFakeTimers();
    const updates = updatesOf({ get, kind: 'store' });
    updates.begin();
    await updates.look();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    expect(get).not.toHaveBeenCalled();
    expect(updates.state()).toMatchObject({ next: null, failed: null, updatedFrom: '0.3.0' });
    expect(fs.readdirSync(at('updates'))).toEqual([]);
  });

  it('keeps the place and says no to a wrong one', async () => {
    await updatesOf().change({ from: at('place'), automatic: false });
    expect(updatesOf().state()).toMatchObject({ from: at('place'), automatic: false });
    await expect(updatesOf().change({ from: 'http://example.com' })).rejects.toThrow('https');
    expect(updatesOf().state().from).toBe(at('place'));
  });
});

describe('looking for a newer version', () => {
  it('tells what is new since this version', async () => {
    publish();
    const { next, problem } = (await looked()).state();
    expect(problem).toBeNull();
    expect(next).toMatchObject({ version: '0.5.0', size: bytes.length });
    expect(next?.news.map((one) => one.version)).toEqual(['0.5.0', '0.4.1']);
  });

  it('offers nothing for the same version, an older one, or another kind of computer', async () => {
    publish();
    expect((await looked({ version: '0.5.0' })).state().next).toBeNull();
    expect((await looked({ version: '0.10.0' })).state().next).toBeNull();
    expect((await looked({ kind: 'darwin-arm64' })).state().next).toBeNull();
  });

  it('says why it found nothing', async () => {
    expect((await looked()).state().problem).toBe('nothing-there');
    publish(release({ files: { 'linux-x64': { name: '../evil.zip', size: 1, sha256 } } }));
    expect((await looked()).state()).toMatchObject({ problem: 'nothing-there', next: null });

    const away = updatesOf();
    await away.change({ from: 'https://example.com' });
    await away.look();
    expect(away.state().problem).toBe('unreachable');
  });
});

describe('getting it', () => {
  it('brings the file and checks it before it is installed', async () => {
    publish();
    const updates = await fetched(await looked());
    expect(updates.state()).toMatchObject({ ready: true, coming: { status: 'done' } });
    const file = await updates.file();
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);

    fs.writeFileSync(file, Buffer.alloc(bytes.length));
    await expect(updates.file()).rejects.toThrow('damaged');
    expect(updates.state().ready).toBe(false);
  });

  it('goes on with a part from the web', async () => {
    fs.mkdirSync(at('updates/0.5.0'), { recursive: true });
    fs.writeFileSync(at(`updates/0.5.0/${NAME}.incomplete`), bytes.subarray(0, 2000));
    const ranges: (string | undefined)[] = [];
    const updates = updatesOf({
      get: async (url, init) => {
        if (url.endsWith('/updates.json')) return Response.json(release());
        ranges.push(init?.headers?.Range);
        return new Response(new Uint8Array(bytes.subarray(2000)), { status: 206 });
      },
    });
    await updates.change({ automatic: true });
    fs.writeFileSync(at('config/updates.json'), JSON.stringify({ from: 'https://example.com' }));
    await updates.look();
    await fetched(updates);
    expect(ranges).toEqual(['bytes=2000-']);
    expect(updates.state().ready).toBe(true);
  });

  it('refuses a file that is not the promised one', async () => {
    publish(release(), Buffer.alloc(bytes.length));
    const { coming, ready } = (await fetched(await looked())).state();
    expect(coming).toMatchObject({ status: 'failed', error: 'The file arrived damaged' });
    expect(ready).toBe(false);
  });

  it('does not start without the room to install it', async () => {
    publish();
    const updates = await looked({ free: 10_000 });
    updates.fetch();
    expect(updates.state()).toMatchObject({ needs: 30_000, coming: null });
  });

  it('deletes what came when the user stops it', async () => {
    publish();
    const updates = await fetched(await looked());
    await updates.stop();
    expect(fs.readdirSync(at('updates'))).toEqual([]);
  });
});

describe('the start after an update', () => {
  it('knows that it worked, and tells it once', async () => {
    publish();
    const before = await fetched(await looked());
    before.begin();
    before.installing();
    expect(saved()).toMatchObject({ last: '0.4.0', trying: '0.5.0' });

    const after = updatesOf({ version: '0.5.0' });
    after.begin();
    expect(after.state()).toMatchObject({ updatedFrom: '0.4.0', failed: null });
    expect(fs.readdirSync(at('updates'))).toEqual([]);
    after.seen();
    expect(after.state().updatedFrom).toBeNull();

    const later = updatesOf({ version: '0.5.0' });
    later.begin();
    expect(later.state().updatedFrom).toBeNull();
  });

  it('deletes the installer that was still in use at the first start', async () => {
    publish();
    const updates = await looked({ version: '0.5.0' });
    updates.begin();
    fs.mkdirSync(at('updates/0.5.0'), { recursive: true });
    fs.writeFileSync(at(`updates/0.5.0/${NAME}`), 'installer');
    await updates.look();
    expect(fs.readdirSync(at('updates'))).toEqual([]);
  });

  it('knows that it did not work, and keeps the file for the user', async () => {
    publish();
    const before = await fetched(await looked());
    before.installing();
    const after = updatesOf();
    after.begin();
    expect(after.state()).toMatchObject({ failed: '0.5.0', updatedFrom: null });
    expect(after.leftFile()).toBe(at(`updates/0.5.0/${NAME}`));
  });

  it('keeps a finished download that waits to be installed', async () => {
    publish();
    await fetched(await looked());
    const later = updatesOf();
    later.begin();
    await later.look();
    expect(later.state().ready).toBe(true);
  });

  it('says nothing in the first start of all', () => {
    const updates = updatesOf();
    updates.begin();
    expect(updates.state()).toMatchObject({ updatedFrom: null, failed: null });
  });
});
