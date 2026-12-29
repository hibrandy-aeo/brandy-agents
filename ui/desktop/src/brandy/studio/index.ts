/**
 * Draws the files that agents make: documents, post images and videos. The marketing tools leave
 * a job in a folder, and the app draws it in a hidden window of its own Chromium. Nothing leaves
 * the computer, and nothing is drawn while the app is closed.
 */
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { drawJob, type Job } from './draw';

const LOOK_EVERY_MS = 150;
const STALE_MS = 24 * 60 * 60 * 1000;
const KEEP_PICTURES_MS = 30 * STALE_MS;

const assetsDir = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'studio')
    : path.join(app.getAppPath(), '..', '..', 'brandy', 'studio');

const readJob = (dir: string): Job | null => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'job.json'), 'utf8')) as Job;
  } catch {
    return null;
  }
};

function finish(dir: string, result: unknown): void {
  // The tool that waited may have been stopped and its folder removed.
  if (!fs.existsSync(dir)) return;
  const temp = path.join(dir, 'done.json.tmp');
  fs.writeFileSync(temp, JSON.stringify(result));
  fs.renameSync(temp, path.join(dir, 'done.json'));
}

/** Pictures from the web that went into a file long ago. The file has its own copy. */
function clearPictures(folder: string): void {
  if (!fs.existsSync(folder)) return;
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name);
    if (Date.now() - fs.statSync(file).mtimeMs > KEEP_PICTURES_MS) fs.rmSync(file, { force: true });
  }
}

export function startStudio(configDir: string, assets = assetsDir()): () => void {
  const jobs = path.join(configDir, 'brandy', 'studio', 'jobs');
  // Nobody can still be waiting from before the app started.
  fs.rmSync(jobs, { recursive: true, force: true });
  fs.mkdirSync(jobs, { recursive: true });
  clearPictures(path.join(configDir, 'brandy', 'studio', 'pictures'));
  let busy = false;
  let seen = new Set<string>();

  const waiting = () => {
    const names = fs.readdirSync(jobs).filter((name) => /^[\w-]+$/.test(name));
    seen = new Set([...seen].filter((name) => names.includes(name)));
    return names.flatMap((name) => {
      const dir = path.join(jobs, name);
      if (fs.existsSync(path.join(dir, 'done.json'))) {
        const age = Date.now() - (fs.statSync(dir, { throwIfNoEntry: false })?.mtimeMs ?? 0);
        if (age > STALE_MS) fs.rmSync(dir, { recursive: true, force: true });
        return [];
      }
      const job = readJob(dir);
      if (!job) return [];
      if (job.until < Date.now()) {
        fs.rmSync(dir, { recursive: true, force: true });
        return [];
      }
      if (!seen.has(name)) {
        fs.writeFileSync(path.join(dir, 'seen'), '');
        seen.add(name);
      }
      return [{ dir, job }];
    });
  };

  const look = async () => {
    try {
      // Keeps marking new jobs as seen while one is being drawn.
      const [next] = waiting().sort((a, b) => a.job.until - b.job.until);
      if (!next || busy) return;
      busy = true;
      try {
        finish(next.dir, await drawJob(next.job, next.dir, assets));
      } catch (error) {
        console.error('[Brandy] Could not draw a file:', error);
        finish(next.dir, { error: `The file could not be drawn: ${(error as Error).message}` });
      } finally {
        busy = false;
      }
    } catch (error) {
      console.error('[Brandy] Studio:', error);
    }
  };
  const timer = setInterval(() => void look(), LOOK_EVERY_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}
