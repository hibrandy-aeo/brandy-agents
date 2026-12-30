/**
 * "Delete my data" and "Uninstall". Windows and the engine hold many of these files open, so
 * the app only writes down what the user picked and restarts. The next start deletes it before
 * anything else runs.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { DataKind, Erased } from './api';

export interface Places {
  /** Agents, jobs, keys and everything else the app keeps for the user. */
  data: string;
  /** What the window itself keeps, such as its size and the look. */
  window: string;
}

export interface Plan {
  kinds: DataKind[];
  uninstall: boolean;
}

export interface Done extends Plan {
  /** Nothing of the user is left in the app's own folder. */
  empty: boolean;
}

/** What each file belongs to. The first rule that the path starts with counts. */
const RULES: [string, DataKind][] = [
  // Whether it remembers at all. Deleting memories must not switch that on again.
  ['config/brandy/memory.json', 'settings'],
  ['config/brandy/memory', 'memory'],
  ['config/brandy/assistant', 'memory'],
  ['config/memory', 'memory'],
  ['config/brandy/profile', 'brands'],
  ['config/brandy/brands', 'brands'],
  ['config/brandy/looks', 'brands'],
  ['config/brandy/projects', 'brands'],
  ['config/brandy/studio/logos', 'brands'],
  ['config/brandy/instructions', 'brands'],
  ['config/brandy/guardrails', 'brands'],
  ['config/.goosehints', 'brands'],
  ['config/brandy/runs', 'jobs'],
  ['config/brandy/automations', 'jobs'],
  ['config/brandy/guard-log', 'jobs'],
  ['config/brandy/asks', 'jobs'],
  ['config/brandy/requests', 'jobs'],
  ['config/brandy/space', 'jobs'],
  ['config/brandy/threads', 'jobs'],
  ['config/brandy/artifacts', 'jobs'],
  ['config/brandy/reminders', 'jobs'],
  ['config/brandy/studio', 'jobs'],
  ['data/sessions', 'jobs'],
  ['data/schedule', 'jobs'],
  ['data/apps', 'jobs'],
  ['data/projects', 'jobs'],
  ['state', 'jobs'],
  ['config/brandy/workflows', 'made'],
  ['config/brandy/markets', 'made'],
  ['config/agents', 'made'],
  ['config/skills', 'made'],
  ['config/recipes', 'made'],
  ['config/.brandy-seed.json', 'made'],
  ['.agents', 'made'],
  ['plugin-downloads', 'made'],
  ['chrome-extension', 'settings'],
  ['skill-uploads', 'made'],
  ['config/brandy/connections', 'keys'],
  ['config/brandy/logins', 'keys'],
  ['config/brandy/signed-out', 'keys'],
  ['config/brandy/mailing-list', 'keys'],
  ['config/brandy', 'settings'],
  ['config/permission', 'settings'],
  ['config/prompts', 'settings'],
  ['config/mcp-apps-cache', 'settings'],
  ['config/tls', 'settings'],
  // The engine adds a folder here for each kind of sign-in, so what is new counts as one.
  ['config', 'keys'],
  ['data/models', 'models'],
  ['model-files', 'models'],
  ['data', 'settings'],
  ['guard-test-', 'settings'],
  ['updates', 'settings'],
  ['models', 'settings'],
];

/** Which drive the models are on. It outlives the settings for as long as there are models. */
const MODELS_PLACE = 'config/brandy/model-storage.json';
const PLAN = 'delete-at-start.json';
const RESULT = 'deleted.json';
/** In use while the app runs, and nothing of the user is in them. */
const WINDOW_KEEPS = /^(Singleton.*|lockfile|Crashpad|DevToolsActivePort)$/;

/** `Local State` holds what the sealed sign-ins and keys are opened with. */
const WINDOW_KINDS: Record<string, DataKind> = {
  logs: 'jobs',
  'Local State': 'keys',
  // Where the user is signed in on websites, in the browser beside the chat.
  'Partitions/browser': 'keys',
};
const PARTITIONS = 'Partitions';

const kindOf = (relative: string): DataKind | undefined =>
  RULES.find(([start]) => relative.startsWith(start))?.[1];

function filesUnder(dir: string, inside = ''): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(path.join(dir, inside), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const name = path.posix.join(inside, entry.name);
    return entry.isDirectory() ? filesUnder(dir, name) : [name];
  });
}

const sizeOf = (file: string) => fs.lstatSync(file, { throwIfNoEntry: false })?.size ?? 0;
const sum = (sizes: number[]) => sizes.reduce((total, size) => total + size, 0);

export function measureFolder(dir: string): { size: number; count: number } {
  const files = filesUnder(dir);
  return { size: sum(files.map((file) => sizeOf(path.join(dir, file)))), count: files.length };
}

function windowFiles({ data, window }: Places): { name: string; kind: DataKind }[] {
  const namesIn = (dir: string) => {
    try {
      return fs.readdirSync(dir);
    } catch {
      return [];
    }
  };
  return namesIn(window)
    .flatMap((name) =>
      name === PARTITIONS
        ? namesIn(path.join(window, name)).map((part) => `${PARTITIONS}/${part}`)
        : [name]
    )
    .filter((name) => !WINDOW_KEEPS.test(name) && path.join(window, name) !== data)
    .map((name) => ({ name, kind: WINDOW_KINDS[name] ?? 'settings' }));
}

/** Bytes for each kind. The models folder can be anywhere and is not in here. */
export function measureData(places: Places): Partial<Record<DataKind, number>> {
  const sizes: Partial<Record<DataKind, number>> = {};
  const add = (kind: DataKind, size: number) => (sizes[kind] = (sizes[kind] ?? 0) + size);
  for (const file of filesUnder(places.data)) {
    const kind = kindOf(file);
    if (kind) add(kind, sizeOf(path.join(places.data, file)));
  }
  for (const { name, kind } of windowFiles(places)) {
    const full = path.join(places.window, name);
    const isFolder = fs.lstatSync(full, { throwIfNoEntry: false })?.isDirectory();
    add(kind, isFolder ? measureFolder(full).size : sizeOf(full));
  }
  return sizes;
}

export function writePlan({ data }: Places, plan: Plan): void {
  fs.writeFileSync(path.join(data, PLAN), JSON.stringify(plan));
}

function readPlan(data: string): Plan | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(data, PLAN), 'utf8')) as Plan;
  } catch {
    return null;
  }
}

/** Removes a folder that has nothing left in it, and what is empty inside. */
function pruneEmpty(dir: string): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) if (entry.isDirectory()) pruneEmpty(path.join(dir, entry.name));
  try {
    fs.rmdirSync(dir);
  } catch {
    // Something of another kind is still in it.
  }
}

/**
 * Does what the user picked before the restart. `removeModels` knows the models folder and
 * runs first, because the note of where that folder is may go too.
 */
export function carryOut(places: Places, removeModels: () => string[]): Done | null {
  const plan = readPlan(places.data);
  if (!plan) return null;
  const picked = new Set(plan.kinds);
  const left: string[] = [];
  const remove = (file: string) => {
    try {
      // Only the link to the models folder goes, never what it points at.
      if (fs.lstatSync(file).isSymbolicLink()) fs.unlinkSync(file);
      else fs.rmSync(file, { recursive: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      left.push(file);
    }
  };

  if (picked.has('models')) left.push(...removeModels());
  for (const file of filesUnder(places.data)) {
    const kind = kindOf(file);
    if (!kind || !picked.has(kind)) continue;
    if (file === MODELS_PLACE && !picked.has('models')) continue;
    remove(path.join(places.data, ...file.split('/')));
  }
  if (picked.size > 0) {
    for (const start of new Set(RULES.map(([start]) => start.split('/')[0]))) {
      for (const name of fs.readdirSync(places.data)) {
        const full = path.join(places.data, name);
        if (name.startsWith(start) && fs.lstatSync(full).isDirectory()) pruneEmpty(full);
      }
    }
  }
  for (const { name, kind } of windowFiles(places)) {
    if (picked.has(kind)) remove(path.join(places.window, name));
  }
  if (picked.size > 0) pruneEmpty(path.join(places.window, PARTITIONS));

  fs.rmSync(path.join(places.data, PLAN), { force: true });
  if (!plan.uninstall && picked.size > 0) {
    const erased: Erased = { kinds: plan.kinds, left };
    fs.writeFileSync(path.join(places.data, RESULT), JSON.stringify(erased));
  }
  return { ...plan, empty: left.length === 0 && filesUnder(places.data).length === 0 };
}

/** What the last restart deleted. Told once. */
export function takeResult({ data }: Places): Erased | null {
  const file = path.join(data, RESULT);
  try {
    const erased = JSON.parse(fs.readFileSync(file, 'utf8')) as Erased;
    fs.rmSync(file);
    return erased;
  } catch {
    return null;
  }
}
