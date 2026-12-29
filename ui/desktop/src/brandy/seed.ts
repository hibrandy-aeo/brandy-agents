import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BuiltIn } from './api';

/** Files the user owns from the first run on: written once and never updated. */
const WRITE_ONCE = new Set(['config.yaml', 'permission.yaml']);
const MANIFEST = '.brandy-seed.json';

const hash = (content: Buffer) => createHash('sha256').update(content).digest('hex');

function listFiles(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return listFiles(path.join(dir, entry.name), relative);
    return entry.isFile() ? [relative] : [];
  });
}

function readManifest(file: string): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

type Part = 'agents' | 'skills';

const partFiles = (seedDir: string, part: Part) =>
  listFiles(path.join(seedDir, part)).map((file) => `${part}/${file}`);

const nameIn = (file: string) => /^name:\s*"?(.+?)"?\s*$/m.exec(fs.readFileSync(file, 'utf8'))?.[1];

/** How the user's copy of each built-in agent or skill compares with the one in the app. */
export function builtIn(seedDir: string, configDir: string, part: Part): BuiltIn[] {
  return partFiles(seedDir, part).map((relative) => {
    const seed = path.join(seedDir, relative);
    const own = path.join(configDir, relative);
    const state = !fs.existsSync(own)
      ? 'missing'
      : hash(fs.readFileSync(own)) === hash(fs.readFileSync(seed))
        ? 'original'
        : 'changed';
    return { name: nameIn(seed) ?? relative, state };
  });
}

export function restore(seedDir: string, configDir: string, part: Part, names: string[]): void {
  const manifestPath = path.join(configDir, MANIFEST);
  const manifest = readManifest(manifestPath);
  for (const relative of partFiles(seedDir, part)) {
    const seed = path.join(seedDir, relative);
    if (!names.includes(nameIn(seed) ?? relative)) continue;
    const content = fs.readFileSync(seed);
    const own = path.join(configDir, relative);
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.writeFileSync(own, content);
    manifest[relative] = hash(content);
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

/** Version 0.4 brought its own memory, which must not ask each time it saves a line. */
function allowMemory(configDir: string): void {
  const file = path.join(configDir, 'permission.yaml');
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replace(
    /^(\s*- )memory__retrieve_memories$/m,
    '$1memory__remember\n$1memory__recall'
  );
  if (next !== text) fs.writeFileSync(file, next);
}

const SETTINGS = 'config.yaml';
const PUT_AWAY = `${SETTINGS}: put away`;
/** It let agents look for tools that are off. They offer the user a connection now. */
const NO_LONGER = 'extensionmanager';

function putAway(configDir: string, manifest: Record<string, string>): boolean {
  if (manifest[PUT_AWAY] === NO_LONGER) return false;
  manifest[PUT_AWAY] = NO_LONGER;
  const file = path.join(configDir, SETTINGS);
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replace(new RegExp(`^(  ${NO_LONGER}:\\n    enabled: )true$`, 'm'), '$1false');
  if (next !== text) fs.writeFileSync(file, next);
  return true;
}

const PERMISSIONS = 'permission.yaml';
const OFFERED = `${PERMISSIONS}: offered`;
const ALLOWED = /^(user:\n(?: .*\n)*?)( +)always_allow:.*\n/m;

const namesIn = (yaml: string) => [...yaml.matchAll(/^ *- (\S+)$/gm)].map(([, name]) => name);

/** What a new version allows from the start is added once, unless the user already decided on it. */
function allowNewTools(
  seedDir: string,
  configDir: string,
  manifest: Record<string, string>
): boolean {
  const seed = path.join(seedDir, PERMISSIONS);
  const file = path.join(configDir, PERMISSIONS);
  if (!fs.existsSync(seed) || !fs.existsSync(file)) return false;
  const names = namesIn(fs.readFileSync(seed, 'utf8'));
  const text = fs.readFileSync(file, 'utf8');
  const decided = new Set([...(manifest[OFFERED] ?? '').split(' '), ...namesIn(text)]);
  const news = names.filter((name) => !decided.has(name));
  if (news.length > 0) {
    const next = text.replace(ALLOWED, (line, before, indent) => {
      // The engine writes the lines of a list as far to the left as the name of the list.
      const dash = /^ *(?=- )/.exec(text.slice(text.indexOf(line) + line.length))?.[0] ?? indent;
      const added = news.map((name) => `${dash}- ${name}\n`).join('');
      return `${before}${indent}always_allow:\n${added}`;
    });
    if (next !== text) fs.writeFileSync(file, next);
  }
  const all = names.join(' ');
  if (manifest[OFFERED] === all) return false;
  manifest[OFFERED] = all;
  return true;
}

/**
 * Copies the built-in agents, skills and settings into the user's config folder.
 * A file the user edited or deleted stays as they left it. Files they never
 * touched are updated when a new version of the app ships a new copy.
 */
export function seedConfig(seedDir: string, configDir: string): string[] {
  fs.mkdirSync(configDir, { recursive: true });
  const manifestPath = path.join(configDir, MANIFEST);
  const manifest = readManifest(manifestPath);
  const written: string[] = [];

  for (const relative of listFiles(seedDir)) {
    const target = path.join(configDir, relative);
    const content = fs.readFileSync(path.join(seedDir, relative));
    const seeded = manifest[relative];
    const exists = fs.existsSync(target);

    if (exists) {
      if (!seeded || WRITE_ONCE.has(relative)) continue;
      const untouched = hash(fs.readFileSync(target)) === seeded;
      if (!untouched || seeded === hash(content)) continue;
    } else if (seeded && !WRITE_ONCE.has(relative)) {
      continue;
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    manifest[relative] = hash(content);
    written.push(relative);
  }

  allowMemory(configDir);
  const offered = allowNewTools(seedDir, configDir, manifest);
  const away = putAway(configDir, manifest);
  if (offered || away || written.length > 0) {
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  }
  return written;
}
