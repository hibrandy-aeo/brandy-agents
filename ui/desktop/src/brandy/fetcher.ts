/** Downloads that survive a lost connection: a stopped one goes on where it was. */
import { createHash, type Hash } from 'node:crypto';
import fs from 'node:fs';
import type { FetchState } from './api';

export type Get = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal; cache?: 'no-store' }
) => Promise<Response>;

export interface RemoteFile {
  name: string;
  url: string;
  size: number;
  /** SHA-256, as hex. */
  sha: string;
}

export interface Job {
  state: FetchState;
  stop: AbortController;
  ended: Promise<void>;
}

/** Tries in a row that bring nothing before the download stops, about four minutes. */
const PATIENCE = 10;
const LONGEST_WAIT = 30_000;
/** A connection that is silent for this long is taken for lost. */
const SILENCE = 45_000;
const SPEED_WINDOW = 10_000;

/** An answer that trying again does not change. */
export class Refused extends Error {}

/** What is on the disk of the file that is coming. `before` counts the files that are done. */
interface Got {
  before: number;
  bytes: number;
  hash: Hash;
}

function count(job: Job, got: Got, bytes: Uint8Array): void {
  got.hash.update(bytes);
  got.bytes += bytes.length;
  job.state.done = got.before + got.bytes;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

const isFull = (error: unknown) =>
  ['ENOSPC', 'EDQUOT'].includes((error as { code?: string } | null)?.code ?? '');

export class Fetcher {
  private readonly jobs = new Map<string, Job>();

  constructor(
    private readonly get: Get,
    private readonly wait: typeof sleep = sleep
  ) {}

  /** Starts a download, or goes on with one that stopped. */
  start(key: string, work: (job: Job) => Promise<void>): void {
    if (this.jobs.get(key)?.state.status === 'running') return;
    const job: Job = {
      state: { status: 'running', step: 'connecting', done: 0, total: 0, speed: 0 },
      stop: new AbortController(),
      ended: Promise.resolve(),
    };
    this.jobs.set(key, job);
    job.ended = work(job).then(
      () => {
        job.state = { ...job.state, status: 'done' };
      },
      (error) => {
        if (job.stop.signal.aborted) this.jobs.delete(key);
        else {
          job.state = {
            ...job.state,
            status: isFull(error) ? 'full' : 'failed',
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }
    );
  }

  state(key: string): FetchState | null {
    return this.jobs.get(key)?.state ?? null;
  }

  /** Done once the file is let go, so that the part can be deleted. */
  async stop(key: string): Promise<void> {
    const job = this.jobs.get(key);
    job?.stop.abort();
    await job?.ended;
  }

  busy(): boolean {
    return [...this.jobs.values()].some(({ state }) => state.status === 'running');
  }

  async ask(job: Job, url: string, headers: Record<string, string> = {}): Promise<Response> {
    const answer = await this.get(url, { headers, signal: job.stop.signal });
    if (answer.ok) return answer;
    const text = `${answer.status} from ${new URL(url).host || 'the folder'}`;
    throw answer.status >= 500 || answer.status === 429 ? new Error(text) : new Refused(text);
  }

  async keepTrying<T>(job: Job, name: string, attempt: () => Promise<T>): Promise<T> {
    let misses = 0;
    for (;;) {
      const before = job.state.done;
      try {
        return await attempt();
      } catch (error) {
        if (job.stop.signal.aborted || error instanceof Refused || isFull(error)) throw error;
        misses = job.state.done > before ? 1 : misses + 1;
        if (misses > PATIENCE) throw error;
        console.error(`[Brandy] ${name} was interrupted:`, error);
        job.state = { ...job.state, step: 'waiting', speed: 0 };
        await this.wait(Math.min(LONGEST_WAIT, 1000 * 2 ** misses), job.stop.signal);
        if (job.stop.signal.aborted) throw error;
      }
    }
  }

  /** Fills `part` up to the whole file and checks that it arrived as it was sent. */
  async fetchFile(job: Job, file: RemoteFile, part: string): Promise<void> {
    if ((fs.statSync(part, { throwIfNoEntry: false })?.size ?? 0) > file.size) fs.rmSync(part);
    const got: Got = { before: job.state.done, bytes: 0, hash: createHash('sha256') };
    if (fs.existsSync(part)) {
      job.state.step = 'checking';
      for await (const chunk of fs.createReadStream(part, { highWaterMark: 4 * 1024 * 1024 })) {
        if (job.stop.signal.aborted) throw new Error('Stopped');
        count(job, got, chunk as Buffer);
      }
    }

    const writer = await fs.promises.open(part, 'a');
    try {
      await this.keepTrying(job, file.name, async () => {
        while (got.bytes < file.size) await this.append(job, file.url, got, writer);
      });
    } finally {
      await writer.close();
    }
    if (got.hash.digest('hex') !== file.sha) {
      fs.rmSync(part);
      throw new Error('The file arrived damaged');
    }
  }

  private async append(
    job: Job,
    url: string,
    got: Got,
    writer: fs.promises.FileHandle
  ): Promise<void> {
    const from = got.bytes;
    const answer = await this.ask(job, url, from ? { Range: `bytes=${from}-` } : {});
    let skip = answer.status === 206 ? 0 : from;
    const samples = [{ at: Date.now(), done: job.state.done }];
    const reader = answer.body!.getReader();
    try {
      for (;;) {
        const { done, value } = await this.orSilence(reader.read());
        if (job.stop.signal.aborted) throw new Error('Stopped');
        if (done) break;
        const bytes = value.subarray(Math.min(skip, value.length));
        skip -= value.length - bytes.length;
        if (!bytes.length) continue;
        await writer.appendFile(bytes);
        count(job, got, bytes);

        const now = Date.now();
        while (samples.length > 1 && now - samples[0].at > SPEED_WINDOW) samples.shift();
        const [oldest, newest] = [samples[0], samples[samples.length - 1]];
        if (now - newest.at > 500) samples.push({ at: now, done: job.state.done });
        const speed =
          now > oldest.at ? ((job.state.done - oldest.done) / (now - oldest.at)) * 1000 : 0;
        job.state = { ...job.state, step: 'downloading', speed };
      }
    } finally {
      reader.cancel().catch(() => {});
    }
    if (got.bytes === from) throw new Error('The connection brought nothing');
  }

  private orSilence<T>(read: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const silence = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('The connection went silent')), SILENCE);
    });
    return Promise.race([read, silence]).finally(() => clearTimeout(timer));
  }
}
