import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { BrandStore, ProjectStore } from './api';
import { fileName } from './documents';
import { brandOfProject } from './projects';
import { readStore } from './store';

const FORMAT = 'brandy-agents-backup';
const STORES = [
  'brands',
  'projects',
  'looks',
  'instructions',
  'guardrails',
  'workflows',
  'automations',
  'profile',
  'memory',
  'skills',
  'agentModels',
  'reminders',
];
const FOLDERS = ['agents', 'skills', 'brandy/memory'];
const MAX_BYTES = 100 * 1024 * 1024;

interface Backup {
  format: typeof FORMAT;
  version: 1;
  files: Record<string, string>;
}

function filesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(full);
    return entry.isFile() ? [full] : [];
  });
}

/** Everything the user made. Keys, sign-ins, chats and models stay on this computer. */
export function makeBackup(configDir: string): Buffer {
  const paths = [
    ...STORES.map((name) => path.join(configDir, 'brandy', `${name}.json`)).filter((file) =>
      fs.existsSync(file)
    ),
    ...FOLDERS.flatMap((name) => filesUnder(path.join(configDir, name))),
  ];
  const files = Object.fromEntries(
    paths.map((file) => [
      path.relative(configDir, file).split(path.sep).join('/'),
      fs.readFileSync(file, 'base64'),
    ])
  );
  const backup: Backup = { format: FORMAT, version: 1, files };
  return gzipSync(JSON.stringify(backup));
}

const ALLOWED = new RegExp(
  `^(?:brandy/(?:${STORES.join('|')})\\.json|(?:${FOLDERS.join('|')})/[^\\\\:]+)$`
);

/** The folders of another computer do not exist here, so those brands get one in the usual place. */
function withLocalFolders(bytes: Buffer, home: string): Buffer {
  const store = JSON.parse(bytes.toString('utf8')) as BrandStore;
  const brands = store.brands.map((brand, index) => {
    if (fs.existsSync(brand.dir)) return brand;
    const dir = index === 0 ? home : path.join(home, fileName(brand.name));
    fs.mkdirSync(dir, { recursive: true });
    return { ...brand, dir };
  });
  return Buffer.from(JSON.stringify({ ...store, brands }, null, 2));
}

/** The same for projects, whose folders are inside those of their brands. */
function withProjectFolders(bytes: Buffer, configDir: string, home: string): Buffer {
  const store = JSON.parse(bytes.toString('utf8')) as ProjectStore;
  const brands = (readStore(configDir, 'brands') as BrandStore | null)?.brands ?? [];
  const projects = store.projects.map((project) => {
    if (fs.existsSync(project.dir)) return project;
    const parent = brandOfProject(project, brands)?.dir ?? home;
    const dir = path.join(parent, 'Projects', fileName(project.name));
    fs.mkdirSync(dir, { recursive: true });
    return { ...project, dir };
  });
  return Buffer.from(JSON.stringify({ open: '', projects }, null, 2));
}

/**
 * Puts a backup in place over what is there. Automations are handed back instead, because
 * they also need a timer in the engine.
 */
export function restoreBackup(
  configDir: string,
  data: Buffer,
  home: string
): { restored: number; automations: unknown[] } {
  let backup: Backup;
  try {
    backup = JSON.parse(gunzipSync(data, { maxOutputLength: MAX_BYTES }).toString('utf8'));
  } catch {
    throw new Error('This file is not a Brandy Agents backup.');
  }
  if (backup?.format !== FORMAT || typeof backup.files !== 'object') {
    throw new Error('This file is not a Brandy Agents backup.');
  }
  const automations: unknown[] = [];
  let restored = 0;
  for (const [name, content] of Object.entries(backup.files)) {
    if (!ALLOWED.test(name) || name.split('/').includes('..') || typeof content !== 'string') {
      continue;
    }
    const saved = Buffer.from(content, 'base64');
    let bytes: Buffer = saved;
    if (name === 'brandy/brands.json') bytes = withLocalFolders(saved, home);
    // The brands come first in a backup, so theirs are known by now.
    if (name === 'brandy/projects.json') bytes = withProjectFolders(saved, configDir, home);
    if (name === 'brandy/automations.json') {
      const list: unknown = JSON.parse(bytes.toString('utf8'));
      if (Array.isArray(list)) automations.push(...list);
      continue;
    }
    const file = path.join(configDir, ...name.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, bytes);
    fs.renameSync(`${file}.tmp`, file);
    restored += 1;
  }
  return { restored, automations };
}
