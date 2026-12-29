import type { LocalModel, FetchState } from '../../../brandy/api';
import { live } from '../live';
import { refreshModelStorage } from '../modelStorage';

export interface Wanted {
  name: string;
  size: number;
  repo: string;
  /** The file to fetch. For a model in parts, the first one. */
  file: string;
  /** Whether this becomes the model of the app once it is here. */
  useWhenDone: boolean;
}

export type Progress = Pick<FetchState, 'step' | 'done' | 'total' | 'speed'>;

export interface Download extends Wanted {
  id: string;
  state: 'running' | 'failed' | 'full';
  progress: Progress | null;
  error?: string;
}

const POLL_MS = 700;
/** Polls that may fail in a row before the download counts as stopped. */
const PATIENCE = 8;
const NEARLY_NOTHING = 200e6;

const models = live<LocalModel[] | null>(null, () => {
  void refreshLocalModels();
  // A model that woke up or finished an answer has a new state and a new speed.
  return window.electron.brandy.models.onLive((now) => {
    if (!now) void refreshLocalModels();
  });
});
const downloads = live<Download[]>([], () => () => {});

/** Downloads that are not done yet, so that they go on after the app was closed. */
const KEPT = 'brandy-downloads';
/** Held by the window that downloads. Every window has its own engine, and one is enough. */
const LOCK = 'brandy-downloads';
let release: (() => void) | null = null;

/** Version 0.3 kept the repository in another place. */
type Kept = Wanted & { request?: { spec: string } };
const kept = (): Wanted[] =>
  (JSON.parse(window.localStorage.getItem(KEPT) ?? '[]') as Kept[]).map(
    ({ name, size, repo, request, file, useWhenDone }) => ({
      name,
      size,
      repo: repo ?? request?.spec,
      file,
      useWhenDone,
    })
  );
const without = ({ repo, file }: Wanted) =>
  kept().filter((one) => one.repo !== repo || one.file !== file);
const keep = (list: Wanted[]) => window.localStorage.setItem(KEPT, JSON.stringify(list));
const forget = (wanted: Wanted) => keep(without(wanted));
export function remember(wanted: Wanted): void {
  const { name, size, repo, file, useWhenDone } = wanted;
  keep([...without(wanted), { name, size, repo, file, useWhenDone }]);
}

export const forgetDownloads = () => window.localStorage.removeItem(KEPT);

const waiters = new Set<(download: Download) => void>();
const misses = new Map<string, number>();
let timer: number | undefined;

/** Models that the engine finds in the models folder. Null until it is known. */
export const useLocalModels = models.useValue;
export const useDownloads = downloads.useValue;

export const runningDownload = (): Download | undefined =>
  downloads.get().find((one) => one.state === 'running');
const isRunning = () => !!runningDownload();

export async function refreshLocalModels(): Promise<LocalModel[]> {
  try {
    const list = await window.electron.brandy.models.list();
    models.set(list);
    return list;
  } catch (error) {
    console.error('[Brandy] Could not list the models on this computer:', error);
    models.set(models.get() ?? []);
    return [];
  }
}

export function onModelReady(listener: (download: Download) => void): () => void {
  waiters.add(listener);
  return () => {
    waiters.delete(listener);
  };
}

const patch = (id: string, change: Partial<Download>) =>
  downloads.set(downloads.get().map((one) => (one.id === id ? { ...one, ...change } : one)));

const drop = (id: string) => downloads.set(downloads.get().filter((one) => one.id !== id));

function follow(download: Download) {
  remember(download);
  if (!release) {
    release = () => {};
    void navigator.locks.request(LOCK, () => new Promise<void>((done) => (release = done)));
  }
  downloads.set([...downloads.get().filter((one) => one.id !== download.id), download]);
  misses.set(download.id, 0);
  timer ??= window.setInterval(() => void poll(), POLL_MS);
}

async function poll() {
  const running = downloads.get().filter((one) => one.state === 'running');
  if (running.length === 0) {
    window.clearInterval(timer);
    timer = undefined;
    release?.();
    release = null;
    return;
  }
  await Promise.all(running.map(check));
}

async function check(download: Download) {
  const progress = await window.electron.brandy.models
    .fetchState(download.repo, download.file)
    .catch(() => null);
  const now = downloads.get().find((one) => one.id === download.id);
  if (now?.state !== 'running') return;
  if (!progress) {
    const count = (misses.get(download.id) ?? 0) + 1;
    misses.set(download.id, count);
    if (count >= PATIENCE) await stopped(download, '');
    return;
  }
  misses.set(download.id, 0);
  if (progress.status === 'done') await finished(download);
  else if (progress.status === 'running') patch(download.id, { progress });
  else await stopped(download, progress.error ?? '', progress.status === 'full');
}

async function finished(download: Download) {
  forget(download);
  drop(download.id);
  await window.electron.brandy.models.shareCopies().catch(() => 0);
  const [list] = await Promise.all([refreshLocalModels(), refreshModelStorage()]);
  const here = list.find(({ repo, file }) => repo === download.repo && file === download.file);
  waiters.forEach((listener) => listener({ ...download, id: here?.id ?? download.id }));
}

async function stopped(download: Download, error: string, noRoom = false) {
  const storage = await refreshModelStorage();
  const full = noRoom || (!!storage && storage.free < NEARLY_NOTHING);
  if (full) forget(download);
  patch(download.id, { state: full ? 'full' : 'failed', error });
  // A full drive needs its room back at once. After a lost connection the part is kept to go on.
  if (full) await clearParts();
}

/** The engine may hold on to the file for a moment after it stops. */
async function clearParts() {
  for (let attempt = 0; attempt < 4 && !isRunning(); attempt++) {
    try {
      await window.electron.brandy.models.clearUnfinished();
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  await refreshModelStorage();
}

export async function startDownload(wanted: Wanted): Promise<void> {
  const { repo, file } = wanted;
  await window.electron.brandy.models.fetch(repo, file);
  follow({ ...wanted, id: `${repo}/${file}`, state: 'running', progress: null, error: undefined });
}

export async function cancelDownload(id: string): Promise<void> {
  const download = downloads.get().find((one) => one.id === id);
  if (download) {
    forget(download);
    drop(id);
    await window.electron.brandy.models.stopFetch(download.repo, download.file);
  }
  await clearParts();
}

/** Goes on with what was still coming when the app was closed. */
export async function resumeDownloads(): Promise<void> {
  const { held } = await navigator.locks.query();
  if (held?.some((lock) => lock.name === LOCK)) return;
  for (const wanted of kept()) await startDownload(wanted);
}
