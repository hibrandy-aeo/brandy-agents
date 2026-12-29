/**
 * Newer versions of the app. They come from any place that holds the files of a release next
 * to an `updates.json`: a web address, or a folder on this computer.
 */
import { compareVersions } from 'compare-versions';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';
import type { UpdateState } from './api';
import { Fetcher, type Get } from './fetcher';

/** Where everyone's updates are, unless the user names another place. */
const PUBLIC_PLACE = 'https://github.com/hibrandy-aeo/brandy-agents/releases/latest/download';

const FIRST_LOOK = 15_000;
const NEXT_LOOK = 6 * 60 * 60 * 1000;
const TELL_EVERY = 700;
/** The file, the same unpacked, and the new app beside the old one. */
const ROOM = 6;

const Version = z.string().regex(/^\d+\.\d+\.\d+$/);
const releaseSchema = z.object({
  version: Version,
  news: z.array(
    z.object({ version: Version, date: z.string().max(40), items: z.array(z.string().max(500)) })
  ),
  files: z.record(
    z.string(),
    z.object({
      name: z.string().regex(/^[\w][\w. -]*$/),
      size: z.number().int().positive(),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
    })
  ),
});
type Release = z.infer<typeof releaseSchema>;

interface Saved {
  /** Where updates come from, if the user picked another place. */
  from?: string;
  automatic?: boolean;
  /** The version that ran last. */
  last?: string;
  /** The version that was being installed when the app closed. */
  trying?: string;
}

/** Reads from a folder the way the app reads from the web, so that both work the same. */
const fromFolder: Get = async (url, init) => {
  const file = fileURLToPath(url);
  if (!fs.existsSync(file)) return new Response(null, { status: 404 });
  const start = Number(init?.headers?.Range?.match(/\d+/)?.[0] ?? 0);
  const body = Readable.toWeb(fs.createReadStream(file, { start })) as ReadableStream<Uint8Array>;
  return new Response(body, { status: start ? 206 : 200 });
};

/** The address of the place, or null when it is neither a folder nor a safe web address. */
export function placeOf(from: string): URL | null {
  if (path.isAbsolute(from)) return pathToFileURL(path.join(from, path.sep));
  try {
    const url = new URL(from.endsWith('/') ? from : `${from}/`);
    const near = ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || (near && url.protocol === 'http:') ? url : null;
  } catch {
    return null;
  }
}

async function shaOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

const freeOn = (dir: string) => {
  const { bavail, bsize } = fs.statfsSync(dir);
  return bavail * bsize;
};

export class Updates {
  private readonly fetcher: Fetcher;
  private readonly get: Get;
  private release: Release | null = null;
  private looking = false;
  private lookedAt: number | null = null;
  private problem: UpdateState['problem'] = null;
  private needs: number | null = null;
  private failed: string | null = null;
  private updatedFrom: string | null = null;
  private telling: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly app: {
      version: string;
      /** Which file of a release is for this copy, such as `darwin-arm64`. For `store` there is none. */
      kind: string;
      folder: string;
      file: string;
    },
    get: Get,
    private readonly tell: (state: UpdateState) => void = () => {},
    private readonly free = freeOn
  ) {
    this.get = (url, init) => (url.startsWith('file:') ? fromFolder : get)(url, init);
    this.fetcher = new Fetcher(this.get);
  }

  /** Sees what became of the last update, then looks for newer versions from time to time. */
  begin(): void {
    const { last, trying } = this.saved();
    const { version } = this.app;
    const byStore = this.isByStore();
    if (trying && !byStore && compareVersions(version, trying) < 0) {
      this.failed = trying;
      const log = path.join(this.app.folder, `${trying}-install.log`);
      if (fs.existsSync(log)) console.error('[Brandy]', fs.readFileSync(log, 'utf8'));
    } else if (last && compareVersions(last, version) < 0) this.updatedFrom = last;
    this.save({ last: version, trying: undefined });
    this.clean((name) => !byStore && this.isNewer(name));
    if (byStore) return;

    const look = () => {
      if (this.state().automatic) void this.look();
    };
    setTimeout(look, FIRST_LOOK).unref();
    setInterval(look, NEXT_LOOK).unref();
  }

  state(): UpdateState {
    const { from = PUBLIC_PLACE, automatic = true } = this.saved();
    const next = this.next();
    return {
      version: this.app.version,
      from,
      automatic,
      looking: this.looking,
      lookedAt: this.lookedAt,
      problem: this.problem,
      next: next && {
        version: next.version,
        size: next.file.size,
        news: next.news.filter((one) => compareVersions(one.version, this.app.version) > 0),
      },
      coming: next && this.fetcher.state(next.version),
      ready: !!next && this.isHere(next.path, next.file.size),
      needs: this.needs,
      failed: this.failed,
      updatedFrom: this.updatedFrom,
    };
  }

  async look(): Promise<void> {
    const place = placeOf(this.state().from);
    if (!place || this.isByStore() || this.looking || this.fetcher.busy()) return;
    this.looking = true;
    this.told();
    try {
      const answer = await this.get(new URL('updates.json', place).href, {
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
      });
      const release = answer.ok
        ? releaseSchema.safeParse(await answer.json().catch(() => null))
        : null;
      this.problem = release?.success ? null : 'nothing-there';
      if (release?.success) {
        this.release = release.data;
        this.needs = null;
        this.clean((name) => name === release.data.version && this.isNewer(name));
      } else if (release) console.error('[Brandy] The list of updates is wrong:', release.error);
    } catch (error) {
      console.error('[Brandy] Could not look for updates:', error);
      this.problem = 'unreachable';
    }
    this.lookedAt = Date.now();
    this.looking = false;
    this.told();
  }

  /** Brings the new version to this computer. It is not installed yet. */
  fetch(): void {
    const next = this.next();
    const place = placeOf(this.state().from);
    if (!next || !place) return;
    fs.mkdirSync(path.dirname(next.path), { recursive: true });
    const needed = next.file.size * ROOM;
    const enough = [this.app.folder, os.tmpdir()].every((dir) => this.free(dir) >= needed);
    this.needs = enough ? null : needed;
    if (enough) {
      this.fetcher.start(next.version, async (job) => {
        job.state.total = next.file.size;
        const url = new URL(encodeURIComponent(next.file.name), place).href;
        const part = `${next.path}.incomplete`;
        await this.fetcher.fetchFile(job, { ...next.file, url, sha: next.file.sha256 }, part);
        fs.renameSync(part, next.path);
      });
      this.telling ??= setInterval(() => this.told(), TELL_EVERY);
    }
    this.told();
  }

  async stop(): Promise<void> {
    const next = this.next();
    if (next) await this.fetcher.stop(next.version);
    this.clean(() => false);
    this.told();
  }

  /** The file to install, once more compared with what the release promised. */
  async file(): Promise<string> {
    const next = this.next();
    if (!next || !this.isHere(next.path, next.file.size)) throw new Error('There is no update.');
    if ((await shaOf(next.path)) === next.file.sha256) return next.path;
    fs.rmSync(next.path);
    this.told();
    throw new Error('The file is damaged. Get the update once more.');
  }

  /** Remembers what is being installed, so that the next start can tell whether it worked. */
  installing(): void {
    this.save({ trying: this.next()?.version });
  }

  /** The file of an update that did not install itself, for the user to open. */
  leftFile(): string | null {
    const folder = path.join(this.app.folder, this.failed ?? '');
    const name = this.failed && fs.existsSync(folder) && fs.readdirSync(folder)[0];
    return name ? path.join(folder, name) : null;
  }

  /** The user has read how the last update went. */
  seen(): void {
    this.failed = null;
    this.updatedFrom = null;
    this.told();
  }

  async change({ from, automatic }: { from?: string; automatic?: boolean }): Promise<void> {
    if (automatic !== undefined) this.save({ automatic });
    if (from !== undefined) {
      if (from && !placeOf(from)) throw new Error('Use a folder, or an address with https.');
      await this.stop();
      this.save({ from: from || undefined });
      Object.assign(this, { release: null, problem: null, lookedAt: null, needs: null });
    }
    this.told();
  }

  private next() {
    const release = this.release;
    const file = release?.files[this.app.kind];
    if (!release || !file || compareVersions(release.version, this.app.version) <= 0) return null;
    const { version, news } = release;
    return { version, news, file, path: path.join(this.app.folder, version, file.name) };
  }

  /** The Microsoft Store brings the new versions of its copy by itself. */
  private isByStore = () => this.app.kind === 'store';

  private isHere(file: string, size: number): boolean {
    return fs.statSync(file, { throwIfNoEntry: false })?.size === size;
  }

  private isNewer = (version: string) => compareVersions(version, this.app.version) > 0;

  private clean(keep: (version: string) => boolean): void {
    const { folder } = this.app;
    if (!fs.existsSync(folder)) return;
    for (const name of fs.readdirSync(folder)) {
      if (Version.safeParse(name).success && keep(name)) continue;
      try {
        fs.rmSync(path.join(folder, name), { recursive: true, force: true });
      } catch {
        // The installer that just ran still holds it. The next look for updates tries again.
      }
    }
  }

  private told(): void {
    if (this.telling && !this.fetcher.busy()) {
      clearInterval(this.telling);
      this.telling = undefined;
    }
    this.tell(this.state());
  }

  private saved(): Saved {
    try {
      return JSON.parse(fs.readFileSync(this.app.file, 'utf8')) as Saved;
    } catch {
      return {};
    }
  }

  private save(change: Saved): void {
    fs.mkdirSync(path.dirname(this.app.file), { recursive: true });
    fs.writeFileSync(this.app.file, JSON.stringify({ ...this.saved(), ...change }, null, 2));
  }
}
