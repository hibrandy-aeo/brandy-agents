// Where Chrome and the agents find each other: small files in the app's own data folder.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** Who may talk to the app: our extension, loaded by hand or from the Chrome Web Store. */
export const EXTENSION_IDS = ['lmcaifjaaliegiolkacnigboagfmpgni'];

/** Chrome starts this program itself and does not say where the app keeps its data. */
export function usualConfigDir(env = process.env, platform = process.platform) {
  if (env.BRANDY_CONFIG_DIR) return env.BRANDY_CONFIG_DIR;
  const home = homedir();
  const data = {
    win32: env.APPDATA || path.join(home, 'AppData', 'Roaming'),
    darwin: path.join(home, 'Library', 'Application Support'),
  }[platform] ?? (env.XDG_CONFIG_HOME || path.join(home, '.config'));
  return path.join(data, 'Brandy Agents', 'agent', 'config');
}

export const chromeDir = (configDir) => path.join(configDir, 'brandy', 'chrome');
export const linksDir = (configDir) => path.join(chromeDir(configDir), 'links');

export function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
export function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const part = `${file}.${process.pid}.tmp`;
  writeFileSync(part, JSON.stringify(value), { mode: 0o600 });
  renameSync(part, file);
}
