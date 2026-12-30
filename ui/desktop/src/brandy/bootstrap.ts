/**
 * Runs before anything else in the main process. It gives the app its own data
 * folder, so it never reads or changes the settings of a separately installed
 * Goose, and puts the built-in agents, skills and settings in place.
 */
import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isInApp } from './appFolder';
import { carryOut } from './erase';
import { LocalModels } from './localModels';
import { engineEnv } from './localService';
import { ModelStorageManager } from './modelStorage';
import { OWN_TOOLS } from './ownTools';
import { seedConfig } from './seed';
import { OWN_KEY_FILE } from './serviceKeys';

const KEPT_GOOSE_ENV = new Set(['GOOSE_BINARY', 'GOOSE_LOCALE', 'GOOSE_DISABLE_KEYRING']);

for (const key of Object.keys(process.env)) {
  if (key.toUpperCase().startsWith('GOOSE_') && !KEPT_GOOSE_ENV.has(key.toUpperCase())) {
    delete process.env[key];
  }
}

export const dataRoot = process.env.BRANDY_PATH_ROOT || path.join(app.getPath('userData'), 'agent');
export const configDir = path.join(dataRoot, 'config');
process.env.GOOSE_PATH_ROOT = dataRoot;

export const seedDir = app.isPackaged
  ? path.join(process.resourcesPath, 'seed')
  : path.join(app.getAppPath(), '..', '..', 'brandy', 'seed');

/** The privacy note and the licenses. */
export const legalDir = app.isPackaged
  ? path.join(process.resourcesPath, 'legal')
  : path.join(app.getAppPath(), '..', '..', 'brandy', 'legal');

export const chromeExtensionDir = app.isPackaged
  ? path.join(process.resourcesPath, 'chrome-extension')
  : path.join(app.getAppPath(), '..', '..', 'brandy', 'chrome-extension');

export const vscodeExtensionDir = app.isPackaged
  ? path.join(process.resourcesPath, 'vscode-extension')
  : path.join(app.getAppPath(), '..', '..', 'brandy', 'vscode-extension');

/** Holds only the "brandy" command, because everything in it can be started by name. */
export const commandDir = app.isPackaged
  ? path.join(process.resourcesPath, 'command')
  : path.join(app.getAppPath(), 'src', 'command');

export const binDir = app.isPackaged
  ? path.join(process.resourcesPath, 'bin')
  : path.join(app.getAppPath(), 'src', 'bin');

export const modelStorage = new ModelStorageManager(dataRoot, configDir);
export const localModels = new LocalModels(() => modelStorage.currentDir(), configDir);

export const places = { data: dataRoot, window: app.getPath('userData') };

/** What the user asked to delete before this start, and whether the app itself goes too. */
export const erased = (() => {
  try {
    const done = carryOut(places, () => {
      const left = localModels.removeAll();
      modelStorage.removeEmptyFolder();
      return left;
    });
    if (done && done.kinds.length > 0) localModels.forgetStarts();
    return done;
  } catch (error) {
    console.error('[Brandy] Could not delete everything:', error);
    return null;
  }
})();
export const uninstalling = erased?.uninstall === true;

if (!uninstalling) {
  try {
    seedConfig(seedDir, configDir);
  } catch (error) {
    console.error('[Brandy] Could not put the built-in agents and skills in place:', error);
  }
}

/** Where chats work with files unless the user picks another folder. */
export const defaultWorkingDir = (() => {
  const usual = path.join(os.homedir(), 'Brandy Agents');
  const dir = isInApp(usual) ? `${usual} Files` : usual;
  if (uninstalling) return dir;
  try {
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return os.homedir();
  }
})();

/** What the engine is started with. Read at each start, because the models folder can change. */
export const backendEnv = (): Record<string, string> => ({
  ...OWN_KEY_FILE,
  ...engineEnv(),
  BRANDY_CONFIG_DIR: configDir,
  GOOSE_TELEMETRY_OFF: '1',
  // Each open chat can have programs of its own, of connected services or Claude Code. The engine
  // closes those that rest longest, and starts them again with the next message. Its limit is 100.
  GOOSE_MAX_ACTIVE_AGENTS: '3',
  GOOSE_TOOL_DEFERRAL: 'lookup',
  GOOSE_TOOL_DEFERRAL_ALWAYS_LOAD: OWN_TOOLS.join(','),
  CUA_DRIVER_RS_TELEMETRY_ENABLED: 'false',
  CUA_TELEMETRY_ENABLED: 'false',
  CUA_DRIVER_RS_UPDATE_CHECK: 'false',
  HF_HUB_CACHE: modelStorage.engineDir(),
});
