import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ModelFetcher } from '../modelFetch';

const COMMIT = 'a'.repeat(40);
const REPO = 'acme/tiny-GGUF';
const FILE = 'tiny-Q4_K_M.gguf';
const bytes = randomBytes(1000);
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

let root: string;
let requests: { url: string; range?: string }[];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-fetch-'));
  requests = [];
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const lfs = (name: string, data: Uint8Array) => ({
  path: name,
  size: data.length,
  lfs: { oid: sha(data) },
});

/** `dropAfter` says for each file request how many bytes arrive before the connection breaks. */
function site({
  files = { [FILE]: bytes } as Record<string, Uint8Array>,
  dropAfter = [] as number[],
  ranges = true,
  tree = Object.entries<Uint8Array>(files).map(([name, data]) => lfs(name, data)),
} = {}) {
  const drops = [...dropAfter];
  return async (url: string, init?: { headers?: Record<string, string> }) => {
    requests.push({ url, range: init?.headers?.Range });
    if (url.endsWith('/revision/main')) return Response.json({ sha: COMMIT });
    if (url.includes('/tree/')) return Response.json(tree);
    const data = files[url.split(`/resolve/${COMMIT}/`)[1]];
    const from = ranges ? Number(init?.headers?.Range?.match(/\d+/)?.[0] ?? 0) : 0;
    const drop = drops.shift();
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        const rest = data.subarray(from);
        stream.enqueue(new Uint8Array(drop === undefined ? rest : rest.subarray(0, drop)));
        if (drop === undefined) stream.close();
      },
      pull(stream) {
        if (drop !== undefined) stream.error(new Error('net::ERR_CONNECTION_RESET'));
      },
    });
    return new Response(body, { status: from ? 206 : 200 });
  };
}

async function fetchAll(fetcher: ModelFetcher, file = FILE) {
  fetcher.start(REPO, file);
  while (fetcher.busy()) await new Promise((resolve) => setTimeout(resolve, 1));
  return fetcher.state(REPO, file);
}
const fetcherFor = (get: ReturnType<typeof site>) =>
  new ModelFetcher(
    () => root,
    get as never,
    async () => {}
  );
const repo = () => path.join(root, 'models--acme--tiny-GGUF');
const saved = (file = FILE) => fs.readFileSync(path.join(repo(), 'snapshots', COMMIT, file));

describe('downloading a model', () => {
  it('puts one copy where the engine looks for it', async () => {
    expect(await fetchAll(fetcherFor(site()))).toMatchObject({ status: 'done', done: 1000 });
    expect(saved().equals(bytes)).toBe(true);
    expect(fs.readFileSync(path.join(repo(), 'refs/main'), 'utf8')).toBe(COMMIT);
    expect(fs.readdirSync(path.join(repo(), 'blobs'))).toEqual([]);
  });

  it('gets the smallest part for pictures along, before the model', async () => {
    const files = {
      [FILE]: bytes,
      'mmproj-F32.gguf': randomBytes(400),
      'mmproj-F16.gguf': randomBytes(200),
      'other-Q8_0.gguf': randomBytes(900),
    };
    expect(await fetchAll(fetcherFor(site({ files })))).toMatchObject({
      status: 'done',
      total: 1200,
    });
    expect(saved('mmproj-F16.gguf').equals(files['mmproj-F16.gguf'])).toBe(true);
    const asked = requests.flatMap(({ url }) => url.split(`/resolve/${COMMIT}/`)[1] ?? []);
    expect(asked).toEqual(['mmproj-F16.gguf', FILE]);
  });

  it('goes on after a lost connection without fetching anything twice', async () => {
    const state = await fetchAll(fetcherFor(site({ dropAfter: [300, 0, 200] })));
    expect(state).toMatchObject({ status: 'done', done: 1000, total: 1000 });
    expect(saved().equals(bytes)).toBe(true);
    const ranges = requests.filter(({ url }) => url.includes('/resolve/')).map((r) => r.range);
    expect(ranges).toEqual([undefined, 'bytes=300-', 'bytes=300-', 'bytes=500-']);
  });

  it('goes on after the app was closed', async () => {
    const part = path.join(repo(), 'blobs', `${sha(bytes)}.brandy.incomplete`);
    fs.mkdirSync(path.dirname(part), { recursive: true });
    fs.writeFileSync(part, bytes.subarray(0, 640));
    expect(await fetchAll(fetcherFor(site()))).toMatchObject({ status: 'done' });
    expect(saved().equals(bytes)).toBe(true);
    expect(requests[requests.length - 1].range).toBe('bytes=640-');
  });

  it('copes with a server that always sends the whole file', async () => {
    const state = await fetchAll(fetcherFor(site({ dropAfter: [300], ranges: false })));
    expect(state).toMatchObject({ status: 'done', done: 1000 });
    expect(saved().equals(bytes)).toBe(true);
  });

  it('fetches every part of a split model', async () => {
    const parts = {
      'big-Q8-00001-of-00002.gguf': randomBytes(50),
      'big-Q8-00002-of-00002.gguf': randomBytes(70),
      'big-Q4-00001-of-00002.gguf': randomBytes(10),
    };
    const first = 'big-Q8-00001-of-00002.gguf';
    const state = await fetchAll(fetcherFor(site({ files: parts })), first);
    expect(state).toMatchObject({ status: 'done', done: 120, total: 120 });
    expect(fs.readdirSync(path.join(repo(), 'snapshots', COMMIT))).toHaveLength(2);
  });

  it('gives up after many tries and keeps the part', async () => {
    const state = await fetchAll(fetcherFor(site({ dropAfter: [400, ...Array(20).fill(0)] })));
    expect(state).toMatchObject({ status: 'failed', done: 400 });
    expect(state?.error).toContain('ERR_CONNECTION_RESET');
    expect(fs.readdirSync(path.join(repo(), 'blobs'))).toHaveLength(1);
  });

  it('never keeps a damaged file', async () => {
    const tree = [{ path: FILE, size: 1000, lfs: { oid: 'b'.repeat(64) } }];
    const state = await fetchAll(fetcherFor(site({ tree })));
    expect(state).toMatchObject({ status: 'failed', error: 'The file arrived damaged' });
    expect(fs.readdirSync(path.join(repo(), 'blobs'))).toEqual([]);
    expect(fs.existsSync(path.join(repo(), 'snapshots'))).toBe(false);
  });

  it('refuses names that lead out of the models folder', async () => {
    const tree = [{ path: '../../evil.gguf', size: 1, lfs: { oid: 'b'.repeat(64) } }];
    const state = await fetchAll(fetcherFor(site({ tree })), '../../evil.gguf');
    expect(state?.status).toBe('failed');
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('lets go of the file when it is stopped', async () => {
    const get = site();
    const endless = async (url: string, init?: { signal?: AbortSignal }) => {
      if (!url.includes('/resolve/')) return get(url);
      const body = new ReadableStream<Uint8Array>({
        start(stream) {
          stream.enqueue(new Uint8Array(bytes.subarray(0, 100)));
          init?.signal?.addEventListener('abort', () => stream.error(new Error('aborted')));
        },
      });
      return new Response(body);
    };
    const fetcher = new ModelFetcher(() => root, endless as never);
    fetcher.start(REPO, FILE);
    while (!fetcher.state(REPO, FILE)?.done) await new Promise((done) => setTimeout(done, 1));
    await fetcher.stop(REPO, FILE);
    expect(fetcher.busy()).toBe(false);
    expect(fetcher.state(REPO, FILE)).toBeNull();
  });
});
