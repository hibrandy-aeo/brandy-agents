import { acpListSchedules } from '../../../acp/schedules';
import type { TeamReply, TeamRequest } from '../../../brandy/api';
import { listAgents } from '../agents';
import {
  createAutomation,
  cronToTiming,
  DEFAULT_TIMING,
  deleteAutomation,
  describeTrigger,
  readRepeat,
  retimeAutomation,
  timingToCron,
  turnAutomation,
  type Timing,
} from '../workflows/automations';
import { getWorkflow, listAutomations, NO_BRAND } from '../workflows/store';
import type { Automation } from '../workflows/types';
import { agentNamed, plain, text } from './teamArgs';

type Args = TeamRequest['args'];

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** What the agent named takes the place of what was there before. */
function timingFrom(args: Args, before: Timing): Timing {
  const time = /^(\d{1,2}):(\d{2})/.exec(text(args.time));
  const said = text(args.weekday).toLowerCase().slice(0, 3);
  const day = DAYS.findIndex((name) => name.slice(0, 3) === said);
  const monthDay = Number(args.day_of_month);
  const repeat =
    text(args.repeat) || day !== -1
      ? readRepeat(text(args.repeat), day !== -1)
      : monthDay
        ? 'month'
        : before.repeat;
  return {
    repeat,
    time: time ? `${time[1].padStart(2, '0')}:${time[2]}` : before.time,
    weekday: day === -1 ? before.weekday : day,
    monthDay: monthDay || before.monthDay,
  };
}

const card = ({ id, name, agent }: Automation, when: string) => ({
  brandyTask: { id, title: name, when, agent: agent ?? '' },
});

export async function scheduleTask(brandId: string, args: Args): Promise<TeamReply> {
  const agents = await listAgents();
  const agent = agentNamed(agents, text(args.agent));
  const cron = timingToCron(timingFrom({ repeat: 'day', ...args }, DEFAULT_TIMING));
  const automation = await createAutomation(
    {
      name: text(args.title),
      trigger: 'schedule',
      cron,
      readOnly: false,
      task: text(args.task),
      agent,
      brandId,
    },
    agents
  );
  const when = describeTrigger({ trigger: 'schedule', cron });
  return {
    text: `Scheduled: ${when}. Each result shows up as a thread. It runs while the app is open.`,
    show: card({ ...automation, agent: agent?.name }, when),
  };
}

interface Scheduled {
  automation: Automation;
  on: boolean;
  running: boolean;
}

async function schedulesOf(brandId: string): Promise<Scheduled[]> {
  const jobs = await acpListSchedules();
  return (await listAutomations())
    .filter((automation) => (automation.brandId ?? NO_BRAND) === brandId)
    .flatMap((automation) => {
      const job = jobs.find(({ id }) => id === automation.id);
      if (!job) return [];
      const on = automation.trigger === 'app-open' ? !automation.off : !job.paused;
      return { automation, on, running: !!job.currentlyRunning };
    });
}

const describe = ({ automation, on }: Scheduled) =>
  `${on ? '' : 'Paused. '}${describeTrigger(automation)}`;

export async function listSchedules(brandId: string): Promise<TeamReply> {
  const rows = (await schedulesOf(brandId)).map(
    (row) =>
      `- ${row.automation.name} (id ${row.automation.id}, ${row.automation.agent ?? 'Brandy'}): ${describe(row)}${row.automation.task ? `\n  Task: ${row.automation.task.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`
  );
  return { text: rows.join('\n') || 'Nothing is scheduled yet.' };
}

async function findSchedule(brandId: string, wanted: string): Promise<Scheduled> {
  const all = await schedulesOf(brandId);
  const name = plain(wanted);
  const found =
    all.find(({ automation }) => automation.id === wanted || plain(automation.name) === name) ??
    all.find(({ automation }) => name && plain(automation.name).includes(name));
  if (found) return found;
  const names = all.map(({ automation }) => `"${automation.name}"`).join(', ');
  throw new Error(
    names
      ? `There is no schedule "${wanted}". There are: ${names}.`
      : 'Nothing is scheduled for this brand.'
  );
}

function switchedTo(state: string): boolean | undefined {
  if (/^(on|resum|activ|start|unpaus)/i.test(state)) return true;
  if (/^(paus|off|stop|inactiv)/i.test(state)) return false;
  return undefined;
}

const TIMES = ['repeat', 'time', 'weekday', 'day_of_month'];
const CHANGES = ['state', 'title', 'task', 'agent', ...TIMES];

export async function changeSchedule(brandId: string, args: Args): Promise<TeamReply> {
  const row = await findSchedule(brandId, text(args.schedule));
  const before = row.automation;
  const given = (key: string) => args[key] !== undefined && args[key] !== '';
  if (!CHANGES.some(given)) throw new Error(`Say what changes: ${CHANGES.join(', ')}.`);
  const retimed = TIMES.some(given);
  const name = text(args.title) || before.name;
  const task = text(args.task);
  const cron = retimed ? timingToCron(timingFrom(args, cronToTiming(before.cron))) : before.cron;
  const agents = await listAgents();
  const agent = agentNamed(agents, text(args.agent) || (before.agent ?? ''));
  const handedOver = !!text(args.agent) && agent?.name !== before.agent;
  const opensWithApp = before.trigger === 'app-open';

  if (before.workflowId && (task || handedOver)) {
    throw new Error(
      'This schedule runs a workflow. The user can change its steps on the Workflows page. Its time and name can be changed here.'
    );
  }
  if (task || handedOver || (retimed && opensWithApp)) {
    if (row.running) throw new Error('It is running right now. Change it when it is done.');
    await createAutomation(
      {
        name,
        trigger: retimed ? 'schedule' : before.trigger,
        cron,
        readOnly: before.readOnly,
        workflow: before.workflowId ? await getWorkflow(before.workflowId) : undefined,
        values: before.inputs,
        task: task || before.task,
        agent,
      },
      agents,
      before
    );
  } else if (retimed || name !== before.name) {
    await retimeAutomation(before, { name, cron });
  }

  const on = switchedTo(text(args.state)) ?? row.on;
  let after = await findSchedule(brandId, before.id);
  if (after.on !== on) {
    await turnAutomation(after.automation, on);
    after = await findSchedule(brandId, before.id);
  }
  const when = describe(after);
  return {
    text: `Changed. "${after.automation.name}" now: ${when}.`,
    show: card(after.automation, when),
  };
}

export async function dropSchedule(brandId: string, args: Args): Promise<TeamReply> {
  const { automation } = await findSchedule(brandId, text(args.schedule));
  await deleteAutomation(automation.id);
  return {
    text: `Deleted "${automation.name}". It will not run again. Its earlier results stay in Threads.`,
  };
}
