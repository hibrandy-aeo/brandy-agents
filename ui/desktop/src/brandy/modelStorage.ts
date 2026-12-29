/**
 * Where local models live. The engine always reads one fixed path, which is a link to
 * the folder the user picked, so changing drives needs no restart. Where a link cannot
 * be made, such as a network drive, the engine gets the real folder at the next start.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isInApp } from './appFolder';

export interface Drive {
  id: string;
  /** The models folder that picking this drive would use. */
  dir: string;
  name: string;
  free: number;
  total: number;
  system: boolean;
}

export interface ModelStorage {
  dir: string;
  drive: string;
  /** Free space where the models are now. */
  free: number;
  total: number;
  /** Bytes that Brandy's models take up in that folder. */
  used: number;
  /** Bytes in downloads that never finished. */
  unfinished: number;
  missing: boolean;
  /** Memory of this computer, which decides how large a model it can run. */
  memory: number;
  drives: Drive[];
}

export interface MoveProgress {
  copied: number;
  total: number;
}

const isWindows = process.platform === 'win32';
const MODEL_FOLDER = /^models--/;
const LARGE = 50 * 1024 * 1024;

const linkPath = (dataRoot: string) => path.join(dataRoot, 'models');
const settingPath = (configDir: string) => path.join(configDir, 'brandy', 'model-storage.json');
const ownFolder = (dataRoot: string) => path.join(dataRoot, 'model-files');
const sharedFolder = () => path.join(os.homedir(), '.cache', 'huggingface', 'hub');

function refuseAppFolder(dir: string): void {
  if (!isInApp(dir)) return;
  throw new Error('Pick a folder outside the one the app is in. An update replaces that folder.');
}

const hasModels = (dir: string): boolean => {
  try {
    return fs.readdirSync(dir).some((name) => MODEL_FOLDER.test(name));
  } catch {
    return false;
  }
};

const same = (a: string, b: string): boolean => {
  const [left, right] = [path.resolve(a), path.resolve(b)];
  return isWindows ? left.toLowerCase() === right.toLowerCase() : left === right;
};

/** Not in a `Brandy Agents` folder as in 0.3, because that is where the app itself may get installed. */
const folderOn = (root: string, current: string) => {
  const before = path.join(root, 'Brandy Agents', 'Models');
  return same(before, current) && !isInApp(before) ? before : path.join(root, 'Brandy Models');
};

export function driveOf(dir: string): string {
  if (isWindows)
    return path
      .parse(dir)
      .root.replace(/[\\/]+$/, '')
      .toUpperCase();
  const volume = dir.match(/^\/(?:Volumes|mnt|media\/[^/]+|run\/media\/[^/]+)\/([^/]+)/);
  return volume ? volume[1] : 'This computer';
}

export class ModelStorageManager {
  constructor(
    private readonly dataRoot: string,
    private readonly configDir: string
  ) {}

  currentDir(): string {
    try {
      const saved = JSON.parse(fs.readFileSync(settingPath(this.configDir), 'utf8')) as {
        dir?: unknown;
      };
      if (typeof saved.dir === 'string' && path.isAbsolute(saved.dir)) return saved.dir;
    } catch {
      // Nothing picked yet.
    }
    // Version 0.2 used the folder that other tools share. Keep reading models from there.
    return hasModels(sharedFolder()) ? sharedFolder() : ownFolder(this.dataRoot);
  }

  /** Whether other AI programs on this computer keep their models there too. */
  isShared(): boolean {
    return same(this.currentDir(), sharedFolder());
  }

  /** Removes the folder once it is empty, and the `Brandy Agents` folder the app put around it. */
  removeEmptyFolder(): void {
    this.clearUnfinished();
    const dir = this.currentDir();
    const around = path.dirname(dir);
    try {
      fs.rmdirSync(dir);
      if (path.basename(around) === 'Brandy Agents') fs.rmdirSync(around);
    } catch {
      // Something else is in it.
    }
  }

  /** The value for HF_HUB_CACHE when the engine starts. */
  engineDir(): string {
    const dir = this.currentDir();
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // The drive is not there. The engine then sees an empty folder, and the app says why.
    }
    return this.pointLinkAt(dir) ? linkPath(this.dataRoot) : dir;
  }

  private pointLinkAt(dir: string): boolean {
    const link = linkPath(this.dataRoot);
    try {
      const existing = fs.lstatSync(link, { throwIfNoEntry: false });
      if (existing) {
        if (!existing.isSymbolicLink()) return false;
        if (fs.existsSync(link) && same(fs.realpathSync(link), fs.realpathSync(dir))) return true;
        fs.unlinkSync(link);
      }
      fs.mkdirSync(this.dataRoot, { recursive: true });
      fs.symlinkSync(dir, link, 'junction');
      if (fs.existsSync(link)) return true;
      fs.unlinkSync(link);
      return false;
    } catch (error) {
      console.error('[Brandy] Could not link the models folder:', error);
      return false;
    }
  }

  /** Returns whether the app has to restart before the engine reads the new folder. */
  use(dir: string): { restart: boolean } {
    if (!path.isAbsolute(dir)) throw new Error('Pick a full folder path.');
    refuseAppFolder(dir);
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.brandy-${process.pid}`);
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);

    const file = settingPath(this.configDir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ dir }, null, 2));
    fs.renameSync(`${file}.tmp`, file);

    const wasLinked = !!fs
      .lstatSync(linkPath(this.dataRoot), { throwIfNoEntry: false })
      ?.isSymbolicLink();
    return { restart: !(this.pointLinkAt(dir) && wasLinked) };
  }

  async state(): Promise<ModelStorage> {
    const dir = this.currentDir();
    const [space, drives] = await Promise.all([spaceOf(dir), listDrives(this.dataRoot, dir)]);
    const sizes = measure(dir);
    return {
      dir,
      drive: driveOf(dir),
      free: space?.free ?? 0,
      total: space?.total ?? 0,
      ...sizes,
      missing: !space,
      memory: os.totalmem(),
      drives,
    };
  }

  /** What a folder that the user picked would mean as the home of the models. */
  async look(picked: string): Promise<Drive | null> {
    const atRoot = path.parse(picked).root === path.resolve(picked);
    const dir = atRoot ? folderOn(picked, this.currentDir()) : path.resolve(picked);
    refuseAppFolder(dir);
    const space = await spaceOf(dir);
    if (!space) return null;
    const id = driveOf(dir);
    return { id, dir, name: id, ...space, system: id === driveOf(os.homedir()) };
  }

  /** Removes what stopped downloads left behind. Never touches a finished model. */
  clearUnfinished(): number {
    let freed = 0;
    for (const repo of modelFolders(this.currentDir())) {
      const blobs = path.join(repo, 'blobs');
      for (const name of namesIn(blobs)) {
        if (!name.endsWith('.incomplete')) continue;
        const file = path.join(blobs, name);
        freed += fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
        fs.rmSync(file, { force: true });
      }
      if (namesIn(blobs).length === 0 && !hasFiles(path.join(repo, 'snapshots'))) {
        fs.rmSync(repo, { recursive: true, force: true });
      }
    }
    return freed;
  }

  /** Where the engine kept two copies of a model file, keeps one and gives it both names. */
  shareCopies(): number {
    let freed = 0;
    for (const repo of modelFolders(this.currentDir())) {
      const blobs = namesIn(path.join(repo, 'blobs'))
        .filter((name) => !name.endsWith('.incomplete'))
        .map((name) => path.join(repo, 'blobs', name));
      for (const file of filesUnder(path.join(repo, 'snapshots'))) {
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.size < LARGE) continue;
        const blob = blobs.find((candidate) => {
          const other = fs.statSync(candidate);
          return other.size === stat.size && other.ino !== stat.ino && sameEnds(candidate, file);
        });
        if (!blob) continue;
        const temp = `${file}.brandy-link`;
        try {
          fs.linkSync(blob, temp);
          fs.renameSync(temp, file);
          freed += stat.size;
        } catch {
          // The drive has no hard links, or the model is in use. Two copies still work.
          fs.rmSync(temp, { force: true });
        }
      }
    }
    return freed;
  }

  /**
   * Copies the models, switches over, then removes the old copies. A failure at any point
   * before the switch leaves the old folder as it was.
   */
  async move(
    to: string,
    repos: string[],
    onProgress: (progress: MoveProgress) => void,
    signal: { cancelled: boolean }
  ): Promise<{ restart: boolean; leftBehind: string[] }> {
    const from = this.currentDir();
    if (same(from, to)) return { restart: false, leftBehind: [] };
    refuseAppFolder(to);
    const relative = path.relative(from, to);
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      throw new Error('Pick a folder outside the current models folder.');
    }

    const names = repos.map((repo) => `models--${repo.replace(/\//g, '--')}`);
    const folders = modelFolders(from).filter((folder) => names.includes(path.basename(folder)));
    const total = folders.reduce((sum, folder) => sum + sizeOnDisk(folder), 0);
    const space = await spaceOf(to);
    if (space && space.free < total) throw new Error('NO_SPACE');

    fs.mkdirSync(to, { recursive: true });
    const made: string[] = [];
    let copied = 0;
    try {
      for (const folder of folders) {
        const target = path.join(to, path.basename(folder));
        if (!fs.existsSync(target)) made.push(target);
        await copyTree(folder, target, signal, (bytes) => {
          copied += bytes;
          onProgress({ copied, total });
        });
      }
    } catch (error) {
      for (const target of made) fs.rmSync(target, { recursive: true, force: true });
      throw error;
    }

    const result = this.use(to);
    const leftBehind: string[] = [];
    for (const folder of folders) {
      try {
        fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch {
        leftBehind.push(folder);
      }
    }
    return { ...result, leftBehind };
  }
}

const namesIn = (dir: string): string[] => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};

const modelFolders = (dir: string): string[] =>
  namesIn(dir)
    .filter((name) => MODEL_FOLDER.test(name))
    .map((name) => path.join(dir, name));

function filesUnder(dir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

const hasFiles = (dir: string) => filesUnder(dir).length > 0;

function sizeOnDisk(dir: string): number {
  const seen = new Set<number>();
  return filesUnder(dir).reduce((sum, file) => {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || (stat.nlink > 1 && seen.has(stat.ino))) return sum;
    seen.add(stat.ino);
    return sum + stat.size;
  }, 0);
}

function measure(dir: string): { used: number; unfinished: number } {
  let used = 0;
  let unfinished = 0;
  for (const repo of modelFolders(dir)) {
    used += sizeOnDisk(repo);
    for (const name of namesIn(path.join(repo, 'blobs'))) {
      if (name.endsWith('.incomplete')) {
        unfinished +=
          fs.statSync(path.join(repo, 'blobs', name), { throwIfNoEntry: false })?.size ?? 0;
      }
    }
  }
  return { used, unfinished };
}

function sameEnds(a: string, b: string): boolean {
  const size = fs.statSync(a).size;
  const length = Math.min(size, 1024 * 1024);
  const read = (file: string, position: number) => {
    const handle = fs.openSync(file, 'r');
    try {
      const buffer = Buffer.alloc(length);
      fs.readSync(handle, buffer, 0, length, position);
      return buffer;
    } finally {
      fs.closeSync(handle);
    }
  };
  return read(a, 0).equals(read(b, 0)) && read(a, size - length).equals(read(b, size - length));
}

async function copyTree(
  from: string,
  to: string,
  signal: { cancelled: boolean },
  onBytes: (bytes: number) => void
): Promise<void> {
  const copies = new Map<number, string>();
  for (const file of filesUnder(from)) {
    if (signal.cancelled) throw new Error('CANCELLED');
    if (file.endsWith('.incomplete')) continue;
    const target = path.join(to, path.relative(from, file));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) {
      if (!fs.lstatSync(target, { throwIfNoEntry: false })) {
        fs.symlinkSync(fs.readlinkSync(file), target);
      }
      continue;
    }
    const first = stat.nlink > 1 ? copies.get(stat.ino) : undefined;
    if (first) {
      try {
        fs.linkSync(first, target);
        continue;
      } catch {
        // No hard links on this drive, so this one becomes a real copy.
      }
    }
    await copyFile(file, target, signal, onBytes);
    copies.set(stat.ino, target);
  }
}

async function copyFile(
  from: string,
  to: string,
  signal: { cancelled: boolean },
  onBytes: (bytes: number) => void
): Promise<void> {
  const source = fs.createReadStream(from, { highWaterMark: 4 * 1024 * 1024 });
  const target = fs.createWriteStream(to);
  try {
    for await (const chunk of source) {
      if (signal.cancelled) throw new Error('CANCELLED');
      const buffer = chunk as Buffer;
      await new Promise<void>((resolve, reject) =>
        target.write(buffer, (error) => (error ? reject(error) : resolve()))
      );
      onBytes(buffer.length);
    }
    await new Promise<void>((resolve, reject) =>
      target.end((error?: Error | null) => (error ? reject(error) : resolve()))
    );
  } catch (error) {
    source.destroy();
    target.destroy();
    throw error;
  }
}

/** Space on the drive that holds a folder, also when the folder does not exist yet. */
async function spaceOf(dir: string): Promise<{ free: number; total: number } | null> {
  let place = path.resolve(dir);
  while (!fs.existsSync(place)) {
    const parent = path.dirname(place);
    if (parent === place) return null;
    place = parent;
  }
  // A missing /Volumes/Disk falls back to the system drive, which is not where the models are.
  if (!isWindows && driveOf(place) !== driveOf(dir)) return null;
  return statSpace(place);
}

async function statSpace(place: string): Promise<{ free: number; total: number } | null> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));
  const read = fs.promises
    .statfs(place)
    .then((stat) => ({ free: stat.bavail * stat.bsize, total: stat.blocks * stat.bsize }))
    .catch(() => null);
  return Promise.race([read, timeout]);
}

async function listDrives(dataRoot: string, current: string): Promise<Drive[]> {
  const homeDrive = driveOf(os.homedir());
  const candidates: { root: string; dir: string }[] = [];
  if (isWindows) {
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const root = `${letter}:\\`;
      const system = `${letter}:` === homeDrive;
      candidates.push({
        root,
        dir: system ? ownFolder(dataRoot) : folderOn(root, current),
      });
    }
  } else {
    const homeDevice = fs.statSync(os.homedir()).dev;
    candidates.push({ root: os.homedir(), dir: ownFolder(dataRoot) });
    const parents =
      process.platform === 'darwin'
        ? ['/Volumes']
        : [`/media/${os.userInfo().username}`, `/run/media/${os.userInfo().username}`, '/mnt'];
    for (const parent of parents) {
      for (const name of namesIn(parent)) {
        const root = path.join(parent, name);
        const stat = fs.lstatSync(root);
        if (stat.isDirectory() && stat.dev !== homeDevice) {
          candidates.push({ root, dir: folderOn(root, current) });
        }
      }
    }
  }

  const drives = await Promise.all(
    candidates.map(async ({ root, dir }): Promise<Drive | null> => {
      const space = await statSpace(root);
      if (!space || space.total < 1e9) return null;
      const id = driveOf(root);
      return { id, dir, name: id, ...space, system: id === homeDrive };
    })
  );
  return drives.filter((drive): drive is Drive => drive !== null);
}
