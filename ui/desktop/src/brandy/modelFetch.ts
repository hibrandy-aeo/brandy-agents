/**
 * Downloads model files. The engine can do this too, but it starts from zero after every
 * lost connection and, on Windows, keeps the file twice. Here a stopped download goes on
 * where it was, and the finished file goes straight to where the engine looks for it.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { FetchState } from './api';
import { Fetcher, Refused, type Get, type Job, type RemoteFile } from './fetcher';
import { EYES } from './localModels';

interface ModelFile extends Omit<RemoteFile, 'url' | 'name'> {
  path: string;
}

const SITE = process.env.HF_ENDPOINT?.replace(/\/+$/, '') || 'https://huggingface.co';
const SHARD = /-\d{5}-of-(\d{5})\.gguf$/;
const PART = '.brandy.incomplete';

interface RemoteEntry {
  path: string;
  size: number;
  lfs?: { oid: string };
}

/** Large models are split into parts that only work together. */
function partsOf(file: string, tree: RemoteEntry[]): ModelFile[] {
  const start = file.replace(SHARD, '');
  const files = tree
    .filter((one) => one.lfs)
    .filter((one) =>
      SHARD.test(file)
        ? SHARD.test(one.path) && one.path.replace(SHARD, '') === start
        : one.path === file
    )
    .map((one) => ({ path: one.path, size: one.size, sha: one.lfs!.oid }));
  const expected = Number(file.match(SHARD)?.[1] ?? 1);
  const safe = files.every(
    ({ path: name, sha }) => !/[\\:]|(^|\/)\.\.?(\/|$)/.test(name) && /^[0-9a-f]{64}$/.test(sha)
  );
  if (files.length !== expected || !safe) throw new Refused(`${file} is not there any more`);
  return files;
}

/** What lets a model look at pictures is a file of its own, and it comes in several sizes. */
const smallestEyes = (tree: RemoteEntry[]): string | undefined =>
  tree
    .filter(({ path: name, lfs }) => lfs && EYES.test(name))
    .sort((a, b) => a.size - b.size || b.path.localeCompare(a.path))[0]?.path;

export class ModelFetcher {
  private readonly fetcher: Fetcher;

  constructor(
    private readonly modelsDir: () => string,
    get: Get,
    wait?: ConstructorParameters<typeof Fetcher>[1]
  ) {
    this.fetcher = new Fetcher(get, wait);
  }

  start(repo: string, file: string): void {
    this.fetcher.start(`${repo}/${file}`, (job) => this.run(job, repo, file));
  }

  state(repo: string, file: string): FetchState | null {
    return this.fetcher.state(`${repo}/${file}`);
  }

  stop(repo: string, file: string): Promise<void> {
    return this.fetcher.stop(`${repo}/${file}`);
  }

  busy(): boolean {
    return this.fetcher.busy();
  }

  private async run(job: Job, repo: string, file: string): Promise<void> {
    const folder = path.join(this.modelsDir(), `models--${repo.replace(/\//g, '--')}`);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Refused(`${repo} is not a repository`);
    const { commit, files } = await this.fetcher.keepTrying(job, file, () =>
      this.plan(job, repo, file)
    );
    job.state.total = files.reduce((sum, { size }) => sum + size, 0);

    for (const one of files) {
      const target = path.join(folder, 'snapshots', commit, ...one.path.split('/'));
      if (fs.statSync(target, { throwIfNoEntry: false })?.size === one.size) {
        job.state.done += one.size;
        continue;
      }
      const part = path.join(folder, 'blobs', `${one.sha}${PART}`);
      fs.mkdirSync(path.dirname(part), { recursive: true });
      const url = `${SITE}/${repo}/resolve/${commit}/${encodeURI(one.path)}`;
      await this.fetcher.fetchFile(job, { ...one, name: one.path, url }, part);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.renameSync(part, target);
    }
    fs.mkdirSync(path.join(folder, 'refs'), { recursive: true });
    fs.writeFileSync(path.join(folder, 'refs', 'main'), commit);
  }

  /** The version of the repository to use, and every file that is needed from it. */
  private async plan(
    job: Job,
    repo: string,
    file: string
  ): Promise<{ commit: string; files: ModelFile[] }> {
    const read = async (address: string) => {
      const answer = await this.fetcher.ask(job, `${SITE}/api/models/${repo}/${address}`);
      return answer.json();
    };
    const { sha: commit } = (await read('revision/main')) as { sha: string };
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Refused(`${repo} has no version to fetch`);
    const top = (await read(`tree/${commit}`)) as RemoteEntry[];
    const folder = file.split('/').slice(0, -1).map(encodeURIComponent).join('/');
    const near = folder ? ((await read(`tree/${commit}/${folder}`)) as RemoteEntry[]) : top;
    const eyes = smallestEyes(top);
    // The model comes last, so that it is complete the moment it shows up.
    return { commit, files: [...(eyes ? partsOf(eyes, top) : []), ...partsOf(file, near)] };
  }
}
