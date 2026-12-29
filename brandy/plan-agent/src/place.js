// Where the program of a plan is, and the home of its own that it gets. The user's settings for the
// same program outside of this app stay out of it, and it stays out of theirs.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { addedPlugins } from '../../claude-agent/src/chats.js';

export const planFolder = (configDir) => path.join(configDir, 'brandy', 'plans');
export const homeOf = (configDir, kind) => path.join(planFolder(configDir), kind);

/** Written by the app when the user connects: the program, and what it needs to start. */
export const savedPlan = (configDir, kind) =>
  JSON.parse(readFileSync(path.join(planFolder(configDir), `${kind}.json`), 'utf8'));

export function writeIfNew(file, text) {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const newest = (folder) =>
  Math.max(0, ...readdirSync(folder, { recursive: true }).map((name) => statSync(path.join(folder, name)).mtimeMs));

/** Gives the program the guides of the app and of the plugins that the user added. */
export function shareSkills(configDir, target) {
  const sources = [configDir, ...addedPlugins(configDir).map(({ folder }) => folder)]
    .map((folder) => path.join(folder, 'skills'))
    .filter(existsSync);
  const wanted = new Map();
  for (const source of sources)
    for (const name of readdirSync(source))
      if (!wanted.has(name) && existsSync(path.join(source, name, 'SKILL.md'))) wanted.set(name, path.join(source, name));
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(target)) if (!wanted.has(name)) rmSync(path.join(target, name), { recursive: true });
  for (const [name, folder] of wanted) {
    const copy = path.join(target, name);
    if (existsSync(copy) && newest(copy) >= newest(folder)) continue;
    rmSync(copy, { recursive: true, force: true });
    cpSync(folder, copy, { recursive: true });
  }
}
