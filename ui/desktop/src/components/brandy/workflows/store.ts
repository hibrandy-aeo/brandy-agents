import { useMemo, useSyncExternalStore } from 'react';
import {
  DEFAULT_GUARDRAILS,
  type Brand,
  type BrandStore,
  type Guardrails,
  type Project,
  type ProjectStore,
} from '../../../brandy/api';
import { brandOfProject, NO_BRAND, openProjectOf } from '../../../brandy/projects';
import { setBrandFolder } from '../../../utils/workingDir';
import { BUILT_IN_WORKFLOWS } from './library';
import type { Assistant } from '../assistant/types';
import type { Chosen } from '../models/useChangeModel';
import type { Reminder } from '../reminders/types';
import type { Space, SpaceView, ThreadNote } from '../threads/types';
import type { Automation, Workflow, WorkflowRun } from './types';

/**
 * The user's workflows, runs, automations, brands and rules. Each is one small JSON file in
 * the app's own folder, read once and kept in memory. Every window reads the file again
 * when it gets focus, so two windows do not overwrite each other for long.
 */
interface Lists {
  workflows: Workflow[];
  runs: WorkflowRun[];
  automations: Automation[];
  profile: Record<string, string>;
  brands: BrandStore;
  projects: ProjectStore;
  instructions: { text: string };
  guardrails: Partial<Guardrails>;
  space: Space;
  threads: Record<string, ThreadNote>;
  agentModels: Record<string, Chosen>;
  reminders: Reminder[];

  assistant: Assistant;
}
type Name = keyof Lists;

const EMPTY: Lists = {
  workflows: [],
  runs: [],
  automations: [],
  profile: {},
  brands: { current: '', brands: [] },
  projects: { open: '', projects: [] },
  instructions: { text: '' },
  guardrails: {},
  space: { chats: {}, pins: {}, views: {} },
  threads: {},
  agentModels: {},
  reminders: [],

  assistant: { on: false, chat: '', notes: [], handOffs: [], desktop: true, briefed: '' },
};
const state: Lists = { ...EMPTY };
const loaded = new Set<Name>();
const listeners = new Set<() => void>();
const MAX_RUNS = 200;
/** The messages of a run are long, and a finished one never sends them again. */
const RUNS_WITH_MESSAGES = 40;

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** How often each list was written, to tell when a file that was just read is already old. */
const writes: Partial<Record<Name, number>> = {};
/** What is on its way to a file, which would still be read in its old state. */
const writing: Partial<Record<Name, Promise<unknown>>> = {};

/** New work starts in the folder of what is on screen. */
function followFolder(name: Name) {
  if (name === 'brands' || name === 'projects') setBrandFolder(placeOnScreen()?.dir);
}

async function load<N extends Name>(name: N): Promise<Lists[N]> {
  await writing[name];
  const before = writes[name];
  try {
    const value = await window.electron.brandyStoreRead(name);
    if (writes[name] !== before) return state[name];
    const fallback = EMPTY[name];
    const ok = Array.isArray(fallback)
      ? Array.isArray(value)
      : !!value && typeof value === 'object' && !Array.isArray(value);
    if (!ok) state[name] = fallback;
    else if (Array.isArray(value)) state[name] = value as Lists[N];
    else state[name] = Object.assign({}, fallback, value);
  } catch (error) {
    console.error(`[Brandy] Could not read ${name}:`, error);
  }
  loaded.add(name);
  followFolder(name);
  emit();
  return state[name];
}

async function save<N extends Name>(name: N, value: Lists[N]): Promise<void> {
  state[name] = value;
  writes[name] = (writes[name] ?? 0) + 1;
  followFolder(name);
  emit();
  const written = window.electron.brandyStoreWrite(name, value);
  writing[name] = written.catch(() => {});
  await written;
}

const ready: Partial<Record<Name, Promise<unknown>>> = {};
function ensure<N extends Name>(name: N): Promise<Lists[N]> {
  ready[name] ??= load(name);
  return ready[name]!.then(() => state[name]);
}

/** Changes what is there at that moment, so that two changes at once do not undo each other. */
async function change<N extends Name>(name: N, next: (value: Lists[N]) => Lists[N]): Promise<void> {
  await ensure(name);
  await save(name, next(state[name]));
}

const withItem = <T extends { id: string }>(all: T[], item: T): T[] =>
  all.some(({ id }) => id === item.id)
    ? all.map((one) => (one.id === item.id ? item : one))
    : [...all, item];

/** For when something other than this window changed the files. */
export const rereadStores = () => Promise.all([...loaded].map((name) => load(name)));

if (typeof window !== 'undefined') window.addEventListener('focus', () => void rereadStores());

function useList<N extends Name>(name: N): Lists[N] {
  void ensure(name);
  return useSyncExternalStore(subscribe, () => state[name]);
}

/** False until the file was read, so that nothing is offered that is already there. */
export const useStoresReady = (...names: Name[]): boolean => {
  names.forEach((name) => void ensure(name));
  return useSyncExternalStore(subscribe, () => names.every((name) => loaded.has(name)));
};

// Workflows

export function useWorkflows(): Workflow[] {
  const own = useList('workflows');
  return [...BUILT_IN_WORKFLOWS, ...own];
}

export async function getWorkflow(id: string): Promise<Workflow | undefined> {
  const own = await ensure('workflows');
  return [...BUILT_IN_WORKFLOWS, ...own].find((workflow) => workflow.id === id);
}

export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function saveWorkflow(workflow: Workflow): Promise<Workflow> {
  const saved = { ...workflow, builtIn: false, updatedAt: new Date().toISOString() };
  await change('workflows', (own) => withItem(own, saved));
  return saved;
}

export async function deleteWorkflow(id: string): Promise<void> {
  await change('workflows', (own) => own.filter((item) => item.id !== id));
}

// Runs

export function useRuns(): WorkflowRun[] {
  return useList('runs');
}

export function useRun(sessionId: string): WorkflowRun | undefined {
  return useList('runs').find((run) => run.sessionId === sessionId);
}

/** Also while it waits for the user's yes to a step. */
export async function isRunning(sessionId: string): Promise<boolean> {
  const run = (await ensure('runs')).find((item) => item.sessionId === sessionId);
  return run?.status === 'running' || run?.status === 'waiting';
}

export async function putRun(run: WorkflowRun): Promise<void> {
  await change('runs', (runs) =>
    [run, ...runs.filter((item) => item.sessionId !== run.sessionId)]
      .slice(0, MAX_RUNS)
      .map((item, index) =>
        index >= RUNS_WITH_MESSAGES && item.status === 'done' ? { ...item, messages: [] } : item
      )
  );
}

export async function patchRun(sessionId: string, patch: Partial<WorkflowRun>): Promise<void> {
  const runs = await ensure('runs');
  if (!runs.some((run) => run.sessionId === sessionId)) return;
  await change('runs', (all) =>
    all.map((run) => (run.sessionId === sessionId ? { ...run, ...patch } : run))
  );
}

// Automations

export function useAutomations(): Automation[] {
  return useList('automations');
}

export async function listAutomations(): Promise<Automation[]> {
  return ensure('automations');
}

export async function putAutomation(automation: Automation): Promise<void> {
  await change('automations', (all) => withItem(all, automation));
}

export const noteAutomation = (id: string, note: Partial<Automation>) =>
  change('automations', (all) => all.map((item) => (item.id === id ? { ...item, ...note } : item)));

export async function removeAutomation(id: string): Promise<void> {
  await change('automations', (all) => all.filter((item) => item.id !== id));
}

// Answers the user gave before, such as their website, offered again next time.

export function useProfile(): Record<string, string> {
  const answers = useList('profile');
  const { current } = useBrands();
  return useMemo(() => {
    const brand = { website: current?.website, audience: current?.audience, offer: current?.about };
    const filled = Object.entries(brand).filter((entry): entry is [string, string] => !!entry[1]);
    return { ...answers, ...Object.fromEntries(filled) };
  }, [answers, current]);
}

export async function rememberAnswers(values: Record<string, string>): Promise<void> {
  const profile = await ensure('profile');
  const short = Object.fromEntries(
    Object.entries(values).filter(([, value]) => value.trim() && value.length <= 300)
  );
  if (Object.keys(short).length > 0) await save('profile', { ...profile, ...short });
}

// Brands. New jobs start in the folder of the one the user picked.

export const currentBrand = (store: BrandStore): Brand | undefined =>
  store.brands.find((brand) => brand.id === store.current) ?? store.brands[0];

export function useBrands(): { current: Brand | undefined; brands: Brand[] } {
  const store = useList('brands');
  return { current: currentBrand(store), brands: store.brands };
}

export const brandsReady = () => ensure('brands');

const applyRules = () => window.electron.brandy.rules.apply();

export async function saveBrand(brand: Brand): Promise<void> {
  const { brands, current } = await ensure('brands');
  const exists = brands.some((item) => item.id === brand.id);
  await save('brands', {
    current: exists ? current : brand.id,
    brands: exists ? brands.map((b) => (b.id === brand.id ? brand : b)) : [...brands, brand],
  });
  await applyRules();
}

const closeProject = async () => {
  if ((await ensure('projects')).open) await change('projects', (all) => ({ ...all, open: '' }));
};

export async function chooseBrand(id: string): Promise<void> {
  await closeProject();
  await save('brands', { ...(await ensure('brands')), current: id });
}

export async function removeBrand(id: string): Promise<void> {
  await closeProject();
  await change('projects', (all) => ({
    ...all,
    projects: all.projects.filter(({ brand }) => brand !== id),
  }));
  const store = await ensure('brands');
  const brands = store.brands.filter((brand) => brand.id !== id);
  await save('brands', {
    brands,
    current: store.current === id ? (brands[0]?.id ?? '') : store.current,
  });
}

// Projects, each a part of the work of one brand

const placeOnScreen = (): Brand | Project | undefined => {
  const brand = currentBrand(state.brands);
  return openProjectOf(state.projects, brand, state.brands.brands) ?? brand;
};

/** The brand or project on screen. */
export async function readPlace(): Promise<Brand | Project | undefined> {
  await Promise.all([ensure('brands'), ensure('projects')]);
  return placeOnScreen();
}

export function useProjects(): { open: Project | undefined; projects: Project[] } {
  const store = useList('projects');
  const { current, brands } = useBrands();
  return { open: openProjectOf(store, current, brands), projects: store.projects };
}

export const readProjects = async () => (await ensure('projects')).projects;

export async function saveProject(project: Project): Promise<void> {
  await change('projects', (all) => ({ ...all, projects: withItem(all.projects, project) }));
  await applyRules();
}

export const savePlace = (place: Brand | Project): Promise<void> =>
  'brand' in place ? saveProject(place) : saveBrand(place);

/** Shows a brand or a project, whichever has this id. General chats have no place to show. */
export async function openPlace(id: string): Promise<void> {
  const project = (await readProjects()).find((one) => one.id === id);
  if (!project) {
    if (id !== NO_BRAND) await chooseBrand(id);
    else if ((await ensure('brands')).brands.length === 0) await closeProject();
    return;
  }
  const { brands, current } = await ensure('brands');
  const brand = brandOfProject(project, brands);
  if (brand && brand.id !== current) await save('brands', { brands, current: brand.id });
  const openedAt = new Date().toISOString();
  await change('projects', ({ projects }) => ({
    open: id,
    projects: projects.map((one) => (one.id === id ? { ...one, openedAt } : one)),
  }));
}

/** Its files stay where they are, and its chats become threads of the brand, which it gives. */
export async function removeProject(id: string): Promise<string> {
  const project = (await readProjects()).find((one) => one.id === id);
  const { brands } = await ensure('brands');
  const brand = (project && brandOfProject(project, brands)?.id) ?? NO_BRAND;
  const main = (await readSpace()).chats[id];
  if (main) {
    await setMainChat(id, null);
    await noteThread(main, { brand, resolved: true });
  }
  await change('threads', (notes) =>
    Object.fromEntries(
      Object.entries(notes).map(([key, note]) => [
        key,
        note.brand === id ? { ...note, brand } : note,
      ])
    )
  );
  await change('projects', ({ open, projects }) => ({
    open: open === id ? '' : open,
    projects: projects.filter((one) => one.id !== id),
  }));
  return brand;
}

// What every agent reads before it starts, and what it may do

export function useInstructions(): string {
  return useList('instructions').text ?? '';
}

export async function saveInstructions(text: string): Promise<void> {
  await save('instructions', { text });
  await applyRules();
}

export function useGuardrails(): Guardrails {
  const saved = useList('guardrails');
  return {
    ...DEFAULT_GUARDRAILS,
    ...saved,
    actions: { ...DEFAULT_GUARDRAILS.actions, ...saved.actions },
  };
}

export async function saveGuardrails(rules: Guardrails): Promise<void> {
  await save('guardrails', rules);
  await applyRules();
}

// The main chat of each brand, what is pinned beside it, and the user's own views

export { NO_BRAND };

export const useSpace = (): Space => useList('space');

export const readSpace = () => ensure('space');

export const setMainChat = (brand: string, sessionId: string | null) =>
  change('space', (space) => {
    const { [brand]: _before, ...rest } = space.chats;
    return { ...space, chats: sessionId ? { ...rest, [brand]: sessionId } : rest };
  });

export const setPins = (brand: string, files: string[]) =>
  change('space', (space) => ({ ...space, pins: { ...space.pins, [brand]: files } }));

export const setViews = (brand: string, views: SpaceView[]) =>
  change('space', (space) => ({ ...space, views: { ...space.views, [brand]: views } }));

// The model of each agent that has one of its own, by the name of the agent

export const useAgentModels = (): Record<string, Chosen> => useList('agentModels');

export const readAgentModels = () => ensure('agentModels');

export const giveAgentModel = (agent: string, chosen: Chosen | null) =>
  change('agentModels', ({ [agent]: _before, ...rest }) =>
    chosen ? { ...rest, [agent]: chosen } : rest
  );

// What the user wants to be reminded of

export const useReminderList = (): Reminder[] => useList('reminders');

export const readReminders = () => ensure('reminders');

export const changeReminders = (next: (all: Reminder[]) => Reminder[]) => change('reminders', next);

// Buddy, the helper beside the main chat

export const useAssistant = (): Assistant => useList('assistant');

export const readAssistant = () => ensure('assistant');

export const changeAssistant = (next: (now: Assistant) => Assistant) => change('assistant', next);

/** Its open conversation, as far as the file was read. */
export const buddysChat = (): string => state.assistant.chat;

// What the app knows about a thread and the engine does not

export const useThreadNotes = (): Record<string, ThreadNote> => useList('threads');

export const readThreadNotes = () => ensure('threads');

export const noteThread = (sessionId: string, note: Partial<ThreadNote>) =>
  change('threads', (notes) => ({ ...notes, [sessionId]: { ...notes[sessionId], ...note } }));

/** The engine gives the id of a deleted chat to a new one, so nothing of the old one may stay. */
export async function forgetThread(sessionId: string): Promise<void> {
  await window.electron.brandy.artifacts.forgetChat(sessionId);
  if ((await ensure('runs')).some((run) => run.sessionId === sessionId)) {
    await change('runs', (runs) => runs.filter((run) => run.sessionId !== sessionId));
  }
  if (sessionId in (await readThreadNotes())) {
    await change('threads', ({ [sessionId]: _gone, ...rest }) => rest);
  }
  const { chats } = await readSpace();
  const brand = Object.keys(chats).find((id) => chats[id] === sessionId);
  if (brand) await setMainChat(brand, null);
}
