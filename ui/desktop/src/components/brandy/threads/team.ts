import { acpChatSessionController } from '../../../acp/chatSessionController';
import { acpChatSessionStore } from '../../../acp/chatSessionStore';
import { giveRole } from '../../../acp/notes';
import { acpRenameSession } from '../../../acp/sessions';
import type { TeamReply, TeamRequest } from '../../../brandy/api';
import { createSession } from '../../../sessions';
import type { Message } from '../../../types/message';
import type { Session } from '../../../types/session';
import type { FixedExtensionEntry } from '../../ConfigContext';
import { agentRecipe, listAgents, type MarketingAgent, modelSettings } from '../agents';
import { filesWritten } from '../code/work';
import { textOf } from '../job/documents';
import { isAnswer } from '../job/unanswered';
import { isOnThisComputer } from '../modelNames';
import { startsTurn } from '../cards/cards';
import { CLOUD } from '../models/cloud';
import type { Chosen } from '../models/useChangeModel';
import { listReminders, setReminder } from '../reminders/teamReminders';
import { listSkills } from '../skills/skills';
import {
  NO_BRAND,
  noteThread,
  readAgentModels,
  readSpace,
  readThreadNotes,
} from '../workflows/store';
import { GO_ON, isLeftOver, LEFT_OVER, thisRun } from './leftOver';
import { hasMail, sendMail } from './mail';
import { fromLead, fromThread, parseFromThread, sharedRole, TEAM_ROLE } from './role';
import { loadSessions } from './sessions';
import { isWorking, statusOf } from './status';
import { agentsNamed, guidesNamed, listOf, plain, text } from './teamArgs';
import { changeSchedule, dropSchedule, listSchedules, scheduleTask } from './teamSchedules';
import type { ThreadNote } from './types';
import { parseUpdate, updateNote } from './update';

const SIDE_BY_SIDE = 4;
const SIDE_BY_SIDE_WHEN_TIGHT = 2;
const LONGEST_REPORT = 2500;
const LISTED = 20;
/** Agents that write to each other must come to an end by themselves, on the user's plan above all. */
const MOST_WRITTEN = 3;
const MOST_ROUNDS = 8;
/** An agent that stopped halfway is asked to go on, which happens right after it stopped. */
const SETTLE_MS = 1500;

const snapshotOf = (id: string) => acpChatSessionStore.getSnapshot(id);

/** Each window runs its own chats, so only one of them knows this one. */
export const leadsHere = (session: string | null) =>
  !!session && !!snapshotOf(session)?.activePromptAttemptId;

async function placeLedBy(chat: string): Promise<string | undefined> {
  const { chats } = await readSpace();
  return Object.entries(chats).find(([, id]) => id === chat)?.[0];
}

async function brandOf(lead: string): Promise<string> {
  return (await placeLedBy(lead)) ?? (await readThreadNotes())[lead]?.brand ?? NO_BRAND;
}

const providerOf = (id: string) => snapshotOf(id)?.session?.provider_name;

/** How many jobs a service does at once. A graphics card holds one, so agents on this computer take turns. */
async function mostAtOnce(service: string): Promise<number> {
  if (isOnThisComputer(service)) return 1;
  if (service !== CLOUD) return Infinity;
  return (await window.electron.brandy.cloud.state()).plan?.sideBySide ?? 1;
}

/** All programs on this computer share the one graphics card. */
const sharedBy = (service: string) => (isOnThisComputer(service) ? 'this computer' : service);

/** Threads that were told to start and have not begun yet. */
const starting = new Set<string>();
const isBusy = (id: string) => starting.has(id) || hasMail(id) || isWorking(id);

async function threadsOf(lead: string) {
  return Object.entries(await readThreadNotes()).filter(([, note]) => note.lead === lead);
}

const waits = (note: ThreadNote) => !!note.task && !note.resolved;

/** After a start of the app, only the chats on screen are there. */
async function load(id: string): Promise<void> {
  if (!snapshotOf(id)?.session) await acpChatSessionController.loadSession(id);
}

let last = Promise.resolve();
const inTurn = (work: () => Promise<void>): Promise<void> => (last = last.then(work));

/** Starts what waits for its turn, as far as there is room. */
export function startWaiting(lead: string): Promise<void> {
  return inTurn(async () => {
    const threads = await threadsOf(lead);
    if (!threads.some(([, note]) => waits(note))) return;
    await load(lead);
    const mine = providerOf(lead) ?? '';
    const serviceOf = (id: string, note: ThreadNote) => providerOf(id) ?? note.service ?? mine;
    const busy = threads.filter(([id]) => isBusy(id));
    const inUse = busy.map(([id, note]) => sharedBy(serviceOf(id, note)));
    // The main chat only thinks for a moment, but on this computer it has the graphics card.
    if (isOnThisComputer(mine) && isBusy(lead)) inUse.push(sharedBy(mine));
    const tight = await window.electron.brandy.ram.isTight();
    let room = (tight ? SIDE_BY_SIDE_WHEN_TIGHT : SIDE_BY_SIDE) - busy.length;
    for (const [id, note] of threads) {
      if (!waits(note) || room <= 0) continue;
      const service = serviceOf(id, note);
      const using = inUse.filter((one) => one === sharedBy(service)).length;
      if (using >= (await mostAtOnce(service))) continue;
      room -= 1;
      inUse.push(sharedBy(service));
      await startThread(id, note.task!);
    }
  });
}

export async function startThread(id: string, task: string): Promise<void> {
  starting.add(id);
  await noteThread(id, { task: undefined, run: thisRun(), asked: Date.now() });
  sendMail(id, { msg: fromLead(task), images: [] });
  starting.delete(id);
}

/** Everything that a closed app left behind waits for its turn again, so it goes on as far as there is room. */
export async function goOnWithTeam(lead: string, now: boolean): Promise<void> {
  for (const [id, note] of await threadsOf(lead)) {
    if (isLeftOver(note)) await noteThread(id, { task: note.task ?? GO_ON, run: thisRun() });
  }
  if (now) await startWaiting(lead);
}

export async function leaveThread(id: string): Promise<void> {
  const { task } = (await readThreadNotes())[id] ?? {};
  await noteThread(id, { run: undefined, task: undefined, stopped: true, resolved: !!task });
}

export async function leaveTeam(lead: string): Promise<void> {
  for (const [id, note] of await threadsOf(lead)) if (isLeftOver(note)) await leaveThread(id);
}

/** Agents also ask for a skill by name here. Then nobody of the team gets the job, but the skill does. */
async function handedTo(name: string, task: string) {
  const agents = await listAgents();
  try {
    return { team: agentsNamed(agents, name), task };
  } catch (error) {
    const skill = (await listSkills()).find((one) => plain(one.name) === plain(name));
    if (!skill) throw error;
    return { team: [], task: `Use the skill "${skill.name}".\n\n${task}` };
  }
}

/** For work that no agent fits, done by Brandy in a thread. */
const brandyRecipe = (title: string, model?: Chosen) => ({
  version: '1.0.0',
  title,
  description: 'Work for the team',
  instructions: 'You are Brandy, and you do this job yourself.',
  ...modelSettings(model),
});

const sharedRecipe = (team: MarketingAgent[], title: string, model?: Chosen) => ({
  version: '1.0.0',
  title,
  description: 'Work that several agents do together',
  instructions: sharedRole(team),
  ...modelSettings(model),
});

/** A chat has one model, so agents that share a thread can not each bring their own. */
async function modelFor(team: MarketingAgent[], brandys?: Chosen): Promise<Chosen | undefined> {
  const models = await readAgentModels();
  const own = team.map(({ name }) => models[name]);
  const kinds = new Set(
    own.map((model = brandys) => (model ? `${model.provider}/${model.model}` : ''))
  );
  if (kinds.size > 1) {
    const list = team.map(({ name }, index) => `${name}: ${own[index]?.model ?? 'same as Brandy'}`);
    throw new Error(
      `The user gave these agents different AI models, so they can not share a thread (${list.join(', ')}). Start one thread for each model.`
    );
  }
  return own[0] ?? brandys;
}

const modelOf = ({ provider_name, model_config }: Session): Chosen | undefined =>
  provider_name && model_config?.model_name
    ? { provider: provider_name, model: model_config.model_name }
    : undefined;

async function openThread(
  lead: string,
  args: TeamRequest['args'],
  extensions: FixedExtensionEntry[]
): Promise<TeamReply> {
  const title = text(args.title) || 'New thread';
  const { team, task } = await handedTo(text(args.agent), text(args.task));
  const { session: leader, activePromptAttemptId: batch } = snapshotOf(lead)!;
  // "Same as Brandy" means this chat, also when other chats now start with another model.
  const model = await modelFor(team, modelOf(leader!));
  const names = team.map(({ name }) => name).join(', ');
  const recipe =
    team.length > 1
      ? sharedRecipe(team, title, model)
      : team.length
        ? agentRecipe(team[0], title, model)
        : brandyRecipe(title, model);
  // They belong to what the thread is, so they are still there after the app was closed.
  if (listOf(args.guides).length) {
    recipe.instructions += guidesNamed(await listSkills(), args.guides);
  }
  const session = await createSession(leader!.working_dir, {
    allExtensions: extensions,
    agentRecipe: recipe,
  });
  await acpRenameSession(session.id, title);
  await giveRole(session.id, TEAM_ROLE);
  await noteThread(session.id, {
    title,
    agent: names || undefined,
    brand: await brandOf(lead),
    service: model?.provider,
    createdAt: new Date().toISOString(),
    lead,
    batch: batch ?? undefined,
    task,
    run: thisRun(),
    reported: false,
  });
  await startWaiting(lead);
  const waits = !!(await readThreadNotes())[session.id]?.task;
  return {
    text: `${waits ? 'It is next in line and starts by itself when there is room, so do not say that all of them work now.' : `${names || 'Brandy'} ${team.length > 1 ? 'are' : 'is'} on it.`} Thread id: ${session.id}. The result comes back to this chat by itself, so do not wait for it.`,
    show: { brandyThread: { id: session.id, title, agent: names } },
  };
}

async function findThread(lead: string, wanted: string): Promise<[string, ThreadNote]> {
  const notes = await readThreadNotes();
  if (notes[wanted]) return [wanted, notes[wanted]];
  const brand = await brandOf(lead);
  const mine = Object.entries(notes).filter(
    ([id, note]) => id !== lead && (note.brand ?? NO_BRAND) === brand
  );
  const byTitle =
    mine.findLast(([, note]) => plain(note.title ?? '') === plain(wanted)) ??
    // Agents often call each other by name. Then the newest thread of that agent is meant.
    mine.findLast(([, note]) =>
      [note.agent, ...(note.agent?.split(', ') ?? [])].some(
        (name) => !!name && plain(name) === plain(wanted)
      )
    ) ??
    mine.findLast(([, note]) => plain(note.title ?? '').includes(plain(wanted)));
  if (byTitle) return byTitle;
  const session = (await loadSessions()).find(
    ({ id, name }) => id === wanted || plain(name) === plain(wanted)
  );
  if (session) return [session.id, {}];
  throw new Error(`There is no thread "${wanted}". See them with threads__list_threads.`);
}

async function writeToThread(lead: string, args: TeamRequest['args']): Promise<TeamReply> {
  const [id, note] = await findThread(lead, text(args.thread));
  await noteThread(id, {
    lead,
    batch: snapshotOf(lead)?.activePromptAttemptId ?? undefined,
    brand: note.brand ?? (await brandOf(lead)),
    reported: false,
    resolved: false,
    asked: Date.now(),
  });
  sendMail(id, { msg: fromLead(text(args.message)), images: [] });
  return {
    text: 'Sent. The answer comes back to this chat by itself, so do not wait for it.',
    show: { brandyThread: { id, title: note.title ?? '', agent: note.agent ?? '' } },
  };
}

const askedBy = ({ role, metadata, content }: Message, isMachine: (text: string) => boolean) => {
  const text = content.map((part) => (part.type === 'text' ? part.text : '')).join('');
  return role === 'user' && metadata.userVisible && !!text.trim() && !isMachine(text);
};
const isFromThread = (text: string) => parseFromThread(text) !== null;
const isNews = (text: string) => isFromThread(text) || parseUpdate(text) !== null;

/** The main chat goes on by itself when results come in, but not forever. */
function checkRounds(lead: string): void {
  const messages = snapshotOf(lead)?.messages ?? [];
  const since = messages.findLastIndex((message) => askedBy(message, isNews));
  const rounds = messages
    .slice(since + 1)
    .filter(
      ({ role, content }) =>
        role === 'user' && content.some((part) => part.type === 'text' && isNews(part.text))
    );
  if (rounds.length > MOST_ROUNDS) {
    throw new Error(
      'This went on for many rounds without the user. Do not hand out more work now: tell the user in a few sentences what is ready and what is open, and ask how to go on.'
    );
  }
}

/** How much each thread wrote since the user or the main chat last asked it for something. */
const written = new Map<string, { since: string; count: number }>();

function checkWritten(id: string): void {
  const messages = snapshotOf(id)?.messages ?? [];
  const since = messages.findLast((message) => askedBy(message, isFromThread))?.id ?? '';
  const before = written.get(id);
  const count = before?.since === since ? before.count : 0;
  if (count >= MOST_WRITTEN) {
    throw new Error(
      'You wrote to other threads often enough for this job. Finish with what you have, and say in your answer what is open.'
    );
  }
  written.set(id, { since, count: count + 1 });
}

async function waitsForMe(id: string, me: string): Promise<boolean> {
  const notes = await readThreadNotes();
  const seen = new Set<string>();
  for (let next = notes[id]?.awaits?.id; next && !seen.has(next); next = notes[next]?.awaits?.id) {
    if (next === me) return true;
    seen.add(next);
  }
  return false;
}

const MAIN_CHAT = /^(the )?(main( chat)?|brandy)$/i;

/** An agent writes to another one. What it says is marked, so nobody takes it for the user's word. */
async function writeAcross(from: string, args: TeamRequest['args']): Promise<TeamReply> {
  const [wanted, message] = [text(args.thread), text(args.message)];
  const notes = await readThreadNotes();
  const brand = await brandOf(from);
  const title = notes[from]?.title ?? 'A thread';
  if (MAIN_CHAT.test(wanted)) {
    const lead = notes[from]?.lead ?? (await readSpace()).chats[brand];
    if (!lead || lead === from) throw new Error('There is no main chat to write to.');
    checkWritten(from);
    sendMail(lead, { msg: fromThread(title, message), images: [] });
    return { text: 'Sent to the main chat. Go on with your own work.' };
  }
  const found = await findThread(from, wanted).catch(() => null);
  if (!found || found[0] === from || (found[1].brand ?? brand) !== brand) {
    throw new Error(
      `There is no other thread "${wanted}" here. These are there:\n${(await listThreads(from)).text}`
    );
  }
  const [id, note] = found;
  const wait = args.wait_for_answer === true;
  if (wait && (await waitsForMe(id, from))) {
    throw new Error('That thread waits for your answer already. Finish your turn first.');
  }
  checkWritten(from);
  if (wait) await noteThread(from, { awaits: { id, since: Date.now() } });
  const mail = fromThread(title, message);
  if (note.task) await noteThread(id, { task: `${note.task}\n\n${mail}` });
  else {
    await noteThread(id, { brand, resolved: false });
    sendMail(id, { msg: mail, images: [] });
  }
  return {
    text: wait
      ? 'Sent. End your turn now with one short sentence. The answer comes to you as a new message.'
      : 'Sent. Go on with your own work, no answer comes back.',
    show: { brandyThread: { id, title: note.title ?? '', agent: note.agent ?? '' } },
  };
}

/** Whoever asked this thread for something gets its answer. */
export async function answerWaiting(id: string, gone = false): Promise<void> {
  const notes = await readThreadNotes();
  for (const [asker, { awaits, resolved }] of Object.entries(notes)) {
    if (awaits?.id !== id) continue;
    await noteThread(asker, { awaits: undefined });
    if (resolved) continue;
    const answer = gone
      ? 'The user deleted this thread, so no answer comes. Go on without it.'
      : (await outcomeOf(id, { ...notes[id], asked: awaits.since })).outcome;
    sendMail(asker, { msg: fromThread(notes[id]?.title ?? 'Another thread', answer), images: [] });
  }
}

const stateOf = (id: string, note: ThreadNote | undefined) => {
  if (isLeftOver(note)) return LEFT_OVER.toLowerCase();
  if (note?.task) return 'next in line';
  if (note?.awaits) return 'waiting for another thread';
  const state = statusOf(id)?.state;
  if (state === 'waiting') return 'waiting for the user';
  if (isBusy(id)) return 'working';
  if (note?.stopped) return 'stopped by the user';
  return note?.resolved ? 'resolved' : 'done';
};

async function listThreads(lead: string): Promise<{ text: string }> {
  const notes = await readThreadNotes();
  const brand = await brandOf(lead);
  const rows = (await loadSessions())
    .filter(({ id }) => id !== lead && (notes[id]?.brand ?? brand) === brand)
    .slice(0, LISTED)
    .map(({ id, name }) => {
      const agent = notes[id]?.agent;
      return `- ${notes[id]?.title ?? name} (id ${id}${agent ? `, ${agent}` : ''}): ${stateOf(id, notes[id])}`;
    });
  return { text: rows.join('\n') || 'There are no threads yet.' };
}

/** Asked to go on, a thread is still at the same work. */
const lastTurn = (messages: Message[]) =>
  messages.slice(
    messages.findLastIndex((message) => startsTurn(message) && textOf(message) !== GO_ON) + 1
  );

const lastAnswer = (messages: Message[]) => {
  const asked = messages.findLastIndex(({ role }) => role === 'user');
  const answer = messages.slice(asked + 1).findLast(isAnswer);
  return answer ? textOf(answer) : '';
};

const samePath = (path: string) => path.replace(/[\\/]+/g, '/').toLowerCase();

/** Where a file is that a model named by its place in the working folder. */
const inFolder = (path: string, folder: string) =>
  /^([a-z]:|[\\/~])/i.test(path) ? path : `${folder}${folder.includes('\\') ? '\\' : '/'}${path}`;

const cut = (long: string) =>
  long.length > LONGEST_REPORT
    ? `${long.slice(0, LONGEST_REPORT)}\n[The rest is in the thread.]`
    : long;

async function outcomeOf(id: string, note: ThreadNote | undefined) {
  await load(id);
  const { messages = [], session } = snapshotOf(id) ?? {};
  const answer = lastAnswer(messages);
  const made = (await window.electron.brandy.artifacts.list()).filter(
    ({ session, madeAt }) => session === id && madeAt >= (note?.asked ?? 0)
  );
  const files = made.map(({ title, files }) => {
    // The pictures beside a web page only show how it looks.
    const [first] = files;
    const paths = (first.type === 'html' ? [first] : files).map(({ path }) => path);
    return `- ${title}: ${paths.join(', ')}`;
  });
  const shown = new Set(made.flatMap(({ files }) => files.map(({ path }) => samePath(path))));
  const written = filesWritten(lastTurn(messages))
    .map((path) => inFolder(path, session?.working_dir ?? ''))
    .filter((path) => !shown.has(samePath(path)));
  const outcome = [
    note?.stopped && 'The user stopped it. Leave it like that until they ask for it again.',
    cut(answer) || (!note?.stopped && 'It stopped without an answer.'),
    files.length > 0 && `Files it made:\n${files.join('\n')}`,
    written.length > 0 &&
      `Files it wrote. These have no card, so name the ones the user wants:\n${written.map((path) => `- ${path}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { outcome, files: made.map((artifact) => artifact.id) };
}

async function readThread(lead: string, args: TeamRequest['args']): Promise<TeamReply> {
  const [id, note] = await findThread(lead, text(args.thread));
  return { text: `State: ${stateOf(id, note)}\n\n${(await outcomeOf(id, note)).outcome}` };
}

/** The main chats and Buddy ask about whatever is due. Any other chat asks only about its own. */
async function threadToRemindOf(chat: string, wanted: string): Promise<string | undefined> {
  if (wanted) return (await findThread(chat, wanted))[0];
  const speaksForAll =
    (await placeLedBy(chat)) !== undefined || (await readThreadNotes())[chat]?.assistant;
  return speaksForAll ? undefined : chat;
}

async function resolveThread(lead: string, args: TeamRequest['args']): Promise<TeamReply> {
  const wanted = text(args.thread)
    .split('\n')
    .map((name) => name.trim())
    .filter(Boolean);
  if (wanted.length === 0) throw new Error('Name the thread.');
  const reopen = args.reopen === true;
  const rows: string[] = [];
  for (const name of wanted) {
    const [id, note] = await findThread(lead, name);
    const title = note.title ?? name;
    const state = stateOf(id, note);
    const open = isLeftOver(note) || note.task || note.awaits || isBusy(id);
    if (!reopen && open) {
      rows.push(`"${title}" stays open, because it is ${state}.`);
      continue;
    }
    await noteThread(id, reopen ? { resolved: false } : { resolved: true, unread: false });
    rows.push(`"${title}" is ${reopen ? 'open again' : 'resolved'}.`);
  }
  return { text: rows.join('\n') };
}

export async function answerLead(
  { session, tool, args }: TeamRequest,
  extensions: FixedExtensionEntry[]
): Promise<TeamReply> {
  const lead = session!;
  switch (tool) {
    case 'write_to_thread':
      return writeAcross(lead, args);
    case 'start_thread':
      checkRounds(lead);
      return openThread(lead, args, extensions);
    case 'message_thread':
      checkRounds(lead);
      return writeToThread(lead, args);
    case 'list_threads':
      return listThreads(lead);
    case 'read_thread':
      return readThread(lead, args);
    case 'schedule_task':
      return scheduleTask(await brandOf(lead), args);
    case 'list_schedules':
      return listSchedules(await brandOf(lead));
    case 'change_schedule':
      return changeSchedule(await brandOf(lead), args);
    case 'delete_schedule':
      return dropSchedule(await brandOf(lead), args);
    case 'resolve_thread':
      return resolveThread(lead, args);
    case 'set_reminder':
      return setReminder(
        await brandOf(lead),
        args,
        await threadToRemindOf(lead, text(args.thread))
      );
    case 'list_reminders':
      return listReminders();
  }
}

/**
 * Tells the main chat what came out, once everything it started together is done. While it works on
 * something else the news waits, because every answer reads the whole chat again.
 */
function reportTo(lead: string): Promise<void> {
  return inTurn(async () => {
    if (isBusy(lead)) return;
    const threads = await threadsOf(lead);
    const batchesOf = (some: typeof threads) => new Set(some.map(([, note]) => note.batch));
    const inWork = batchesOf(
      threads.filter(([id, note]) => waits(note) || !!note.awaits || isBusy(id))
    );
    const done = batchesOf(threads.filter(([, note]) => note.finished));
    const news = threads.filter(
      ([, note]) => note.reported === false && done.has(note.batch) && !inWork.has(note.batch)
    );
    // Whoever pressed stop knows about it, and the main chat would only start it again.
    const worth = batchesOf(news.filter(([, note]) => !note.stopped));
    const open = threads
      .filter(([id, note]) => waits(note) || !!note.awaits || isBusy(id))
      .map(([, note]) => note.title ?? '');
    const told: Parameters<typeof updateNote>[0] = [];
    for (const [id, note] of news.filter(([, note]) => worth.has(note.batch))) {
      await noteThread(id, { reported: true, finished: false });
      const { title = '', agent = '' } = note;
      told.push({ id, title, agent, ...(await outcomeOf(id, note)) });
    }
    if (told.length > 0) sendMail(lead, { msg: updateNote(told, open), images: [] });
  });
}

export function onFinished(id: string): void {
  window.setTimeout(async () => {
    if (isBusy(id)) return;
    try {
      const { lead, awaits } = (await readThreadNotes())[id] ?? {};
      if (awaits) return await noteThread(id, { run: thisRun(), unread: false });
      await answerWaiting(id);
      if (lead) await noteThread(id, { finished: true });
      for (const chat of lead ? [lead, id] : [id]) {
        await reportTo(chat);
        await startWaiting(chat);
      }
    } catch (error) {
      console.error('[Brandy] Could not pass on the result of a thread:', error);
    }
  }, SETTLE_MS);
}
