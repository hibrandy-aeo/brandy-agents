import fs from 'node:fs';
import path from 'node:path';
import type { BrandStore, FileContent, Library, LibraryFolder, Project, Room } from './api';
import { fileName } from './documents';
import { languageOfFile } from '../utils/codeFiles';
import { readStore, writeStore } from './store';

const SKIP = new Set(['node_modules', 'Models', '__pycache__', 'venv']);
const MAX_FILES = 1500;
const MAX_DEPTH = 5;
const MAX_TEXT = 2 * 1024 * 1024;
const MAX_IMAGE = 15 * 1024 * 1024;
const MAX_PDF = 100 * 1024 * 1024;
const MAX_OFFICE = 30 * 1024 * 1024;

const TEXT = new Set('txt csv tsv srt vtt log'.split(' '));
const isText = (file: string) => TEXT.has(extension(file)) || !!languageOfFile(path.basename(file));
const IMAGES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
const OFFICE: Record<string, 'sheets' | 'word'> = { xlsx: 'sheets', docx: 'word' };
/** Files that only show something. Anything else could be a program, so it opens in its folder. */
const OPENS = new Set([
  ...'md markdown txt csv tsv json html htm xml yaml yml srt vtt css svg log'.split(' '),
  ...Object.keys(IMAGES),
  ...'pdf docx xlsx pptx doc xls ppt odt ods rtf mp4 mov mp3 wav webm'.split(' '),
]);

const extension = (file: string) => path.extname(file).slice(1).toLowerCase();

export interface Root {
  id: string;
  dir: string;
  /** Somewhere else on the computer, which the user added to the brand. */
  linked?: boolean;
}

export function brandFolders(
  store: BrandStore | null,
  fallback: string,
  projects: Project[] = []
): Root[] {
  const brands = store?.brands.length ? store.brands : [{ id: '', dir: fallback }];
  return [...brands, ...projects].flatMap(
    ({ id, dir, folders }: Pick<Project, 'id' | 'dir'> & { folders?: string[] }): Root[] => [
      { id, dir },
      ...(folders ?? []).map((folder) => ({ id, dir: folder, linked: true })),
    ]
  );
}

const PROJECTS = 'Projects';

/** Its own folder inside the brand's. Files are copied in, folders stay where they are. */
export async function makeProjectFolder(
  brandDir: string,
  name: string,
  paths: string[]
): Promise<{ dir: string; folders: string[] }> {
  const parent = path.join(brandDir, PROJECTS);
  fs.mkdirSync(parent, { recursive: true });
  const dir = freeName(parent, fileName(name));
  fs.mkdirSync(dir);
  const isFolder = (one: string) => fs.statSync(one).isDirectory();
  await addFiles(
    dir,
    paths.filter((one) => !isFolder(one))
  );
  return { dir, folders: paths.filter(isFolder) };
}

export function listFiles(roots: Root[]): Library {
  const places = new Set(roots.map(({ dir }) => path.resolve(dir)));
  const library: Library = { files: [], folders: [] };
  const walk = (dir: string, brandId: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (library.files.length >= MAX_FILES) return;
      if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;
      const full = path.join(dir, entry.name);
      const stat = fs.statSync(full, { throwIfNoEntry: false });
      if (!stat) continue;
      const item = {
        path: full,
        name: entry.name,
        parent: dir,
        brandId,
        changedAt: stat.mtimeMs,
      };
      if (entry.isDirectory()) {
        // A brand folder inside another one lists its own files.
        if (SKIP.has(entry.name) || depth >= MAX_DEPTH || places.has(full)) continue;
        library.folders.push(item);
        walk(full, brandId, depth + 1);
      } else if (entry.isFile()) {
        library.files.push({ ...item, size: stat.size });
      }
    }
  };
  for (const { id, dir, linked } of roots) {
    const root = path.resolve(dir);
    if (linked) library.folders.push(linkedFolder(root, id));
    walk(root, id, 0);
  }
  library.files.sort((a, b) => b.changedAt - a.changedAt);
  // A folder that only holds the folders of projects would look empty.
  const used = new Set([...library.files, ...library.folders].map(({ parent }) => parent));
  const holds = (dir: string) => [...places].some((place) => path.dirname(place) === dir);
  library.folders = library.folders.filter(
    (folder) => folder.linked || used.has(folder.path) || !holds(folder.path)
  );
  return library;
}

function linkedFolder(dir: string, brandId: string): LibraryFolder {
  const stat = fs.statSync(dir, { throwIfNoEntry: false });
  return {
    path: dir,
    name: path.basename(dir) || dir,
    parent: '',
    brandId,
    changedAt: stat?.mtimeMs ?? 0,
    linked: true,
    away: !stat,
  };
}

const MAX_GIVEN = 200;

/** Remembers what the user attached to a message: agents may use it without asking again. */
export function rememberGiven(configDir: string, paths: string[]): void {
  const known = (readStore(configDir, 'given') as string[] | null) ?? [];
  const next = [...new Set([...paths.map((given) => path.resolve(given)), ...known])];
  writeStore(configDir, 'given', next.slice(0, MAX_GIVEN));
}

/** Only files in the user's brand folders, also when a link inside one points elsewhere. */
export function assertInFolders(file: string, folders: { dir: string }[]): string {
  const real = fs.realpathSync(file);
  const ok = folders.some(({ dir }) => {
    if (!fs.existsSync(dir)) return false;
    const relative = path.relative(fs.realpathSync(dir), real);
    return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
  });
  if (!ok) throw new Error('This file is outside your brand folders.');
  return real;
}

export function readFile(file: string): FileContent {
  const ext = extension(file);
  const { size } = fs.statSync(file);
  if (isText(file) && size <= MAX_TEXT)
    return { kind: 'text', text: fs.readFileSync(file, 'utf8') };
  if (IMAGES[ext] && size <= MAX_IMAGE) {
    return { kind: 'image', url: `data:${IMAGES[ext]};base64,${fs.readFileSync(file, 'base64')}` };
  }
  if (ext === 'pdf' && size <= MAX_PDF) return { kind: 'pdf', bytes: fs.readFileSync(file) };
  if (OFFICE[ext] && size <= MAX_OFFICE) return { kind: OFFICE[ext], bytes: fs.readFileSync(file) };
  return { kind: 'other' };
}

/** A name that is still free in the folder: "Plan.pdf", "Plan 2.pdf". */
function freeName(folder: string, name: string): string {
  const { name: base, ext } = path.parse(name);
  let free = path.join(folder, name);
  for (let n = 2; fs.existsSync(free); n++) free = path.join(folder, `${base} ${n}${ext}`);
  return free;
}

/** Copies files and folders from elsewhere on the computer. */
export async function addFiles(folder: string, paths: string[]): Promise<string[]> {
  const added: string[] = [];
  for (const from of paths) {
    const to = freeName(folder, path.basename(from));
    await fs.promises.cp(from, to, { recursive: true, errorOnExist: true, force: false });
    added.push(to);
  }
  return added;
}

export async function makeFolder(parent: string, name: string): Promise<string> {
  const folder = freeName(parent, name);
  await fs.promises.mkdir(folder);
  return folder;
}

/** How much room is left on the drive of a folder. */
export async function roomFor(dir: string): Promise<Room> {
  const { bavail, blocks, bsize } = await fs.promises.statfs(dir);
  return { free: bavail * bsize, total: blocks * bsize };
}

export const opensSafely = (file: string) => OPENS.has(extension(file));
