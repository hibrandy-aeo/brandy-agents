import cronstrue from 'cronstrue';
import {
  acpCreateSchedule,
  acpDeleteSchedule,
  acpListSchedules,
  acpPauseSchedule,
  acpRunScheduleNow,
  acpUnpauseSchedule,
  acpUpdateSchedule,
} from '../../../acp/schedules';
import { slugifyName } from './text';
import { brandText } from '../../../brandy/brandText';
import type { Brand, Project } from '../../../brandy/api';
import { brandOfProject, projectText } from '../../../brandy/projects';
import { listAgents, type MarketingAgent } from '../agents';
import { scheduledTaskRecipe } from '../scheduledTask';
import { automationRecipe } from './compile';
import {
  brandsReady,
  getWorkflow,
  listAutomations,
  noteAutomation,
  putAutomation,
  readPlace,
  readProjects,
  removeAutomation,
  readAgentModels,
} from './store';
import type { Automation, AutomationTrigger, Workflow } from './types';

export const AUTOMATIONS_CHANGED = 'brandy:automations-changed';
const changed = () => window.dispatchEvent(new CustomEvent(AUTOMATIONS_CHANGED));

/** The scheduler needs a time even for automations that start with the app. It stays paused. */
const PLACEHOLDER_CRON = '0 0 9 * * *';

export interface AutomationDraft {
  /** Of a brand or a project. Without it, the one on screen. */
  brandId?: string;
  name: string;
  trigger: AutomationTrigger;
  cron: string;
  readOnly: boolean;
  workflow?: Workflow;
  values?: Record<string, string>;
  task?: string;
  agent?: MarketingAgent | null;
}

// Scheduled jobs start in whatever folder the engine runs in, which can be another brand's.
function aboutPlace(place: Brand | Project, brands: Brand[]): string {
  const rest = `If other notes describe another one, leave those aside. Save files in ${place.dir}. Do not ask for what is written here.`;
  return 'brand' in place
    ? projectText(
        place,
        brandOfProject(place, brands),
        `This job is for this project only. ${rest}`
      )
    : brandText(place, `This job is for this brand only. ${rest}`);
}

/** With `before`, the new version takes the place of that automation and keeps its results. */
export async function createAutomation(
  draft: AutomationDraft,
  agents: MarketingAgent[],
  before?: Automation
): Promise<Automation> {
  const { brands } = await brandsReady();
  const wanted = before?.brandId ?? draft.brandId;
  const place =
    [...brands, ...(await readProjects())].find(({ id }) => id === wanted) ??
    (wanted ? brands[0] : await readPlace());
  const about = place && aboutPlace(place, brands);
  const id = before?.id ?? `${slugifyName(draft.name) || 'automation'}-${Date.now().toString(36)}`;
  const recipe = draft.workflow
    ? automationRecipe(draft.workflow, draft.values ?? {}, agents, draft.readOnly, about)
    : scheduledTaskRecipe(
        draft.agent ?? null,
        draft.task ?? '',
        draft.readOnly,
        about,
        draft.agent ? (await readAgentModels())[draft.agent.name] : undefined
      );
  const onOpen = draft.trigger === 'app-open';
  let paused = false;
  if (before) {
    const job = (await acpListSchedules()).find((item) => item.id === id);
    // An automation that starts with the app is always paused, so that says nothing.
    paused = !!job?.paused && before.trigger === 'schedule';
    if (job) await acpDeleteSchedule(id);
  }
  await acpCreateSchedule({ id, recipe, cron: onOpen ? PLACEHOLDER_CRON : draft.cron });
  if (onOpen || paused) await acpPauseSchedule(id);
  const automation: Automation = {
    id,
    name: draft.name.trim(),
    brandId: place?.id,
    workflowId: draft.workflow?.id,
    task: draft.workflow ? undefined : draft.task?.trim(),
    agent: draft.workflow ? undefined : draft.agent?.name,
    trigger: draft.trigger,
    cron: onOpen ? '' : draft.cron,
    readOnly: draft.readOnly,
    inputs: draft.values ?? {},
    createdAt: before?.createdAt ?? new Date().toISOString(),
    seenAt: before?.seenAt ?? new Date().toISOString(),
    seen: before?.seen,
    stopped: before?.stopped,
    lastOpenRun: before?.lastOpenRun,
    off: onOpen ? before?.off : undefined,
  };
  await putAutomation(automation);
  changed();
  return automation;
}

/** Changes only when it runs and what it is called. */
export async function retimeAutomation(
  before: Automation,
  change: Pick<Automation, 'name' | 'cron'>
): Promise<void> {
  if (change.cron !== before.cron) await acpUpdateSchedule(before.id, change.cron);
  await putAutomation({ ...before, ...change });
  changed();
}

/** What starts with the app is always paused for the scheduler, so it has a switch of its own. */
export async function turnAutomation(automation: Automation, on: boolean): Promise<void> {
  if (automation.trigger === 'app-open') await putAutomation({ ...automation, off: !on });
  else if (on) await acpUnpauseSchedule(automation.id);
  else await acpPauseSchedule(automation.id);
  changed();
}

/**
 * Schedules hold a copy of the workflow, the agents and the brand they were made with, so a
 * change to one of those has to reach them too. Gives the number of automations it touched.
 */
export async function refreshAutomations(
  uses: (automation: Automation, workflow: Workflow | undefined) => boolean
): Promise<number> {
  const agents = await listAgents();
  const running = (await acpListSchedules()).filter((job) => job.currentlyRunning);
  let count = 0;
  for (const automation of await listAutomations()) {
    const { workflowId, name, trigger, cron, readOnly, inputs, task } = automation;
    const workflow = workflowId ? await getWorkflow(workflowId) : undefined;
    if ((workflowId && !workflow) || !uses(automation, workflow)) continue;
    if (running.some((job) => job.id === automation.id)) continue;
    const agent = agents.find((item) => item.name === automation.agent);
    await createAutomation(
      { name, trigger, cron, readOnly, workflow, values: inputs, task, agent },
      agents,
      automation
    );
    count += 1;
  }
  return count;
}

/** What a project had on a schedule goes on for its brand when the project is gone. */
export async function moveAutomations(from: string, to: string): Promise<void> {
  const ids = (await listAutomations()).filter(({ brandId }) => brandId === from).map((a) => a.id);
  await Promise.all(ids.map((id) => noteAutomation(id, { brandId: to })));
  await refreshAutomations(({ id }) => ids.includes(id));
}

export const refreshForAgent = (name: string) =>
  refreshAutomations(
    (automation, workflow) =>
      automation.agent === name || !!workflow?.steps.some((step) => step.agent === name)
  );

export async function deleteAutomation(id: string): Promise<void> {
  try {
    await acpDeleteSchedule(id);
  } catch (error) {
    // Already gone from the scheduler is fine. Anything else the user should see.
    const jobs = await acpListSchedules();
    if (jobs.some((job) => job.id === id)) throw error;
  }
  await removeAutomation(id);
  changed();
}

/** Runs it once, now. The call returns when the run has finished. */
export async function runAutomationNow(automation: Pick<Automation, 'id' | 'trigger'>) {
  // A paused schedule does not run, and automations that start with the app are kept paused.
  if (automation.trigger === 'app-open') await acpUnpauseSchedule(automation.id);
  try {
    return await acpRunScheduleNow(automation.id);
  } finally {
    if (automation.trigger === 'app-open') await acpPauseSchedule(automation.id).catch(() => {});
    changed();
  }
}

// The user's own day, not the UTC one.
const today = () => new Date().toLocaleDateString('en-CA');

/** Called once when the app starts: runs what should run on opening, at most once a day. */
export async function runAppOpenAutomations(): Promise<void> {
  const automations = (await listAutomations()).filter(
    (automation) =>
      automation.trigger === 'app-open' && !automation.off && automation.lastOpenRun !== today()
  );
  if (automations.length === 0) return;
  const jobs = await acpListSchedules();
  for (const automation of automations) {
    const job = jobs.find((item) => item.id === automation.id);
    if (!job || job.currentlyRunning) continue;
    await putAutomation({ ...automation, lastOpenRun: today() });
    try {
      await runAutomationNow(automation);
    } catch (error) {
      console.error(`[Brandy] Automation ${automation.id} did not run:`, error);
    }
  }
}

export function describeTrigger(automation: Pick<Automation, 'trigger' | 'cron'>): string {
  if (automation.trigger === 'app-open') return 'When the app opens, once a day';
  return describeCron(automation.cron);
}

// A friendly picker in place of cron text.

export type Repeat = 'day' | 'weekday' | 'week' | 'month';
export interface Timing {
  repeat: Repeat;
  time: string;
  weekday: number;
  monthDay: number;
}

export const DEFAULT_TIMING: Timing = { repeat: 'week', time: '09:00', weekday: 1, monthDay: 1 };

const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** Models also say "daily", "Weekdays" or only name the day. */
export function readRepeat(repeat: string, onDay: boolean): Repeat {
  const said = repeat.toLowerCase();
  if (said.startsWith('month')) return 'month';
  if (/^week ?day/.test(said)) return 'weekday';
  if (said.startsWith('week') || onDay) return 'week';
  return 'day';
}

export function timingToCron({ repeat, time, weekday, monthDay }: Timing): string {
  const [hour, minute] = time.split(':').map((part) => Number(part) || 0);
  const at = `0 ${minute} ${hour}`;
  if (repeat === 'day') return `${at} * * *`;
  // Day names, because schedulers disagree on whether day 1 is Sunday or Monday.
  if (repeat === 'weekday') return `${at} * * MON-FRI`;
  if (repeat === 'week') return `${at} * * ${DAY_NAMES[weekday % 7]}`;
  return `${at} ${Math.min(Math.max(monthDay, 1), 28)} * *`;
}

export function cronToTiming(cron?: string): Timing {
  const parts = cron?.trim().split(/\s+/);
  if (!parts || parts.length !== 6) return DEFAULT_TIMING;
  const [, minute, hour, dayOfMonth, , dayOfWeek] = parts;
  if (!/^\d+$/.test(minute) || !/^\d+$/.test(hour)) return DEFAULT_TIMING;
  const time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  if (/^\d+$/.test(dayOfMonth))
    return { ...DEFAULT_TIMING, repeat: 'month', time, monthDay: Number(dayOfMonth) };
  const day = dayOfWeek.toUpperCase();
  if (day === '1-5' || day === 'MON-FRI') return { ...DEFAULT_TIMING, repeat: 'weekday', time };
  if (/^\d$/.test(day))
    return { ...DEFAULT_TIMING, repeat: 'week', time, weekday: Number(day) % 7 };
  if (DAY_NAMES.includes(day))
    return { ...DEFAULT_TIMING, repeat: 'week', time, weekday: DAY_NAMES.indexOf(day) };
  return { ...DEFAULT_TIMING, repeat: 'day', time };
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function describeCron(cron: string): string {
  const timing = cronToTiming(cron);
  if (timingToCron(timing) !== cron) {
    try {
      return cronstrue.toString(cron, { verbose: false });
    } catch {
      return cron;
    }
  }
  const [hour, minute] = timing.time.split(':').map(Number);
  const at = new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  if (timing.repeat === 'day') return `Every day at ${at}`;
  if (timing.repeat === 'weekday') return `Weekdays at ${at}`;
  if (timing.repeat === 'week') return `${DAYS[timing.weekday]}s at ${at}`;
  return `Day ${timing.monthDay} of every month at ${at}`;
}
