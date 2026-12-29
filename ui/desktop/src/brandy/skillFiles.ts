/** Takes over skills that were made elsewhere, for Claude, Codex, Goose and similar tools. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FoundSkill } from './api';
import { readDoc } from './plugins';
import { createSource, slugify } from './sources';
import { unzip } from './zip';

const LIMITS = { files: 2000, bytes: 50 * 1024 * 1024 };
const SKIP = new Set(['.git', 'node_modules', '__MACOSX', '.DS_Store']);
const PROGRAM = /\.(py|js|mjs|cjs|ts|sh|bash|ps1|bat|cmd|exe|rb|pl|php)$/i;
const DEPTH = 5;

const isDir = (file: string) => !!fs.statSync(file, { throwIfNoEntry: false })?.isDirectory();
const skillFileIn = (dir: string) =>
  fs.readdirSync(dir).find((name) => name.toLowerCase() === 'skill.md');

function skillFolders(dir: string, depth = DEPTH): string[] {
  if (skillFileIn(dir)) return [dir];
  if (depth === 0) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name))
    .flatMap((entry) => skillFolders(path.join(dir, entry.name), depth - 1));
}

function filesIn(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) return filesIn(path.join(dir, entry.name), relative);
    return entry.isFile() ? [relative] : [];
  });
}

interface Staged extends FoundSkill {
  /** The skill's folder, or its file when it is nothing else. */
  source: string;
}

export class SkillFiles {
  private readonly stageRoot: string;
  private readonly staged = new Map<string, Staged>();

  constructor(
    dataRoot: string,
    private readonly configDir: string
  ) {
    this.stageRoot = path.join(dataRoot, 'skill-uploads');
    fs.rmSync(this.stageRoot, { recursive: true, force: true });
  }

  /** Shows what is in the files. Nothing is added yet. */
  inspect(files: string[]): FoundSkill[] {
    const found = files.flatMap((file) => this.read(file));
    this.staged.clear();
    for (const skill of found) this.staged.set(skill.id, skill);
    return found.map(({ source: _source, ...skill }) => skill);
  }

  private read(file: string): Staged[] {
    const name = path.basename(file);
    if (isDir(file)) return this.fromFolder(file, name);
    if (/\.(zip|skill)$/i.test(name)) {
      if (fs.statSync(file).size > LIMITS.bytes) throw new Error(`${name} is too large.`);
      const folder = path.join(this.stageRoot, crypto.randomUUID(), path.parse(name).name);
      fs.mkdirSync(folder, { recursive: true });
      unzip(fs.readFileSync(file), folder, LIMITS);
      return this.fromFolder(folder, name);
    }
    if (/\.(md|markdown|txt)$/i.test(name)) {
      const parsed = path.parse(file);
      const fallback = /^skill$/i.test(parsed.name) ? path.basename(parsed.dir) : parsed.name;
      return [this.found(file, file, fallback, [])];
    }
    throw new Error(`${name} is not a skill. Choose a .md, .zip or .skill file.`);
  }

  private fromFolder(folder: string, label: string): Staged[] {
    const folders = skillFolders(folder);
    if (folders.length === 0) throw new Error(`${label} has no file named SKILL.md in it.`);
    return folders.map((dir) => {
      const main = skillFileIn(dir)!;
      const others = filesIn(dir).filter((file) => file !== main);
      return this.found(dir, path.join(dir, main), path.basename(dir), others);
    });
  }

  private found(source: string, file: string, fallback: string, others: string[]): Staged {
    const { name, description, body, described } = readDoc(file, fallback);
    const slug = slugify(name);
    if (!slug) throw new Error(`${path.basename(file)} has no name that can be used.`);
    return {
      id: crypto.randomUUID(),
      source,
      name: slug,
      description: described ? description : '',
      instructions: body,
      files: others.length,
      programs: others.filter((other) => PROGRAM.test(other)).length,
      taken: fs.existsSync(path.join(this.configDir, 'skills', slug)),
    };
  }

  add(picks: { id: string; description: string }[]): string[] {
    return picks.map(({ id, description }) => {
      const skill = this.staged.get(id);
      if (!skill) throw new Error('Choose the file again.');
      const target = path.join(this.configDir, 'skills', skill.name);
      const before = `${target}.before`;
      fs.rmSync(before, { recursive: true, force: true });
      if (fs.existsSync(target)) fs.renameSync(target, before);
      try {
        createSource(this.configDir, {
          kind: 'skill',
          title: skill.name,
          description,
          content: skill.instructions,
        });
        if (isDir(skill.source)) this.copyOthers(skill.source, target);
        fs.rmSync(before, { recursive: true, force: true });
      } catch (error) {
        fs.rmSync(target, { recursive: true, force: true });
        if (fs.existsSync(before)) fs.renameSync(before, target);
        throw error;
      }
      return skill.name;
    });
  }

  private copyOthers(from: string, target: string): void {
    const main = skillFileIn(from);
    const others = filesIn(from).filter((file) => file !== main);
    const size = others.reduce((sum, file) => sum + fs.statSync(path.join(from, file)).size, 0);
    if (others.length > LIMITS.files || size > LIMITS.bytes) {
      throw new Error('This skill is too large.');
    }
    for (const file of others) {
      fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
      fs.copyFileSync(path.join(from, file), path.join(target, file));
    }
  }
}
