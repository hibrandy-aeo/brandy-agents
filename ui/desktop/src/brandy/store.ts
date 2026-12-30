import fs from 'node:fs';
import path from 'node:path';

/** Small JSON files the app keeps for the user, such as their workflows, brands and rules. */
const NAMES = new Set([
  'workflows',
  'runs',
  'automations',
  'profile',
  'brands',
  'looks',
  'given',
  'instructions',
  'guardrails',
  'connections',
  'memory',
  'skills',
  'space',
  'threads',
  'projects',
  'markets',
  'agentModels',
  'reminders',

  'assistant',
]);
const MAX_BYTES = 4 * 1024 * 1024;

function fileFor(configDir: string, name: string): string {
  if (!NAMES.has(name)) throw new Error('Unknown store.');
  return path.join(configDir, 'brandy', `${name}.json`);
}

export function readStore(configDir: string, name: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(fileFor(configDir, name), 'utf8'));
  } catch {
    return null;
  }
}

export function writeStore(configDir: string, name: string, value: unknown): void {
  const file = fileFor(configDir, name);
  const text = JSON.stringify(value, null, 2);
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('Too much to save.');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Write beside the file first, so a crash never leaves half a file.
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}
