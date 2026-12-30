import type { TeamReply, TeamRequest } from '../../../brandy/api';
import { plain, text } from '../threads/teamArgs';
import { readReminders } from '../workflows/store';
import { addReminder, changeReminder, isOpen, removeReminder } from './reminders';
import type { Reminder, Repeat } from './types';
import { timeFrom } from './when';
import { momentOf, repeatLabel } from './words';

type Args = TeamRequest['args'];

const REPEATS = new Set<string>(['day', 'weekday', 'week', 'month']);
const MINUTE = 60_000;

const nowText = () =>
  new Date().toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Undefined when the agent gave no time at all. */
export function askedTime(args: Args, now: number): number | undefined {
  const minutes = Number(args.in_minutes);
  if (minutes > 0) return now + minutes * MINUTE;
  const said = text(args.at);
  if (!said) return undefined;
  const [, day = '', clock = ''] = /^(\S+?)(?:[T\s]+(\S+))?$/.exec(said) ?? [];
  const at = timeFrom(day, clock || '09:00');
  if (Number.isNaN(at)) {
    throw new Error(`Write the time such as "2027-01-31 09:00". It is ${nowText()} now.`);
  }
  if (at <= now) throw new Error(`That time is over. It is ${nowText()} now.`);
  return at;
}

const whenOf = ({ at, repeat }: Reminder) =>
  `${momentOf(at)}${repeat ? `, ${repeatLabel(repeat).toLowerCase()}` : ''}`;

async function find(wanted: string): Promise<Reminder> {
  const open = (await readReminders()).filter(isOpen);
  const name = plain(wanted);
  const found =
    open.find((one) => one.id === wanted || plain(one.text) === name) ??
    open.find((one) => name && plain(one.text).includes(name));
  if (found) return found;
  const names = open.map((one) => `"${one.text}"`).join(', ');
  throw new Error(
    names ? `There is no such reminder. There are: ${names}.` : 'No reminder is set.'
  );
}

export async function setReminder(place: string, args: Args, thread?: string): Promise<TeamReply> {
  const now = Date.now();
  const wanted = text(args.reminder);
  const at = askedTime(args, now);
  const about = text(args.about);
  const repeat = REPEATS.has(text(args.repeat)) ? (text(args.repeat) as Repeat) : undefined;

  if (!wanted) {
    if (!about) throw new Error('Say what to remind the user of.');
    if (!at) throw new Error(`Say when, with at or in_minutes. It is ${nowText()} now.`);
    const added = await addReminder({ text: about, at, repeat, place, thread });
    return {
      text: `The reminder is set: ${whenOf(added)}. The user sees it in the Reminders tab.`,
    };
  }
  const before = await find(wanted);
  if (args.remove === true) {
    await removeReminder(before.id);
    return { text: `The reminder "${before.text}" is gone.` };
  }
  const next: Reminder = {
    ...before,
    text: about || before.text,
    at: at ?? before.at,
    repeat: args.repeat === undefined ? before.repeat : repeat,
    thread: thread ?? before.thread,
  };
  await changeReminder(before.id, next);
  return { text: `The reminder "${next.text}" is changed: ${whenOf(next)}.` };
}

export async function listReminders(): Promise<TeamReply> {
  const open = (await readReminders()).filter(isOpen).sort((a, b) => a.at - b.at);
  const rows = open.map((one) => `- ${one.text} (id ${one.id}): ${whenOf(one)}`);
  return { text: `It is ${nowText()} now.\n${rows.join('\n') || 'No reminder is set.'}` };
}
