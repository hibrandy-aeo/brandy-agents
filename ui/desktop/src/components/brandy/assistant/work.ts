import type { TeamReply, TeamRequest } from '../../../brandy/api';
import { answerLead } from '../threads/team';
import { STATES } from '../threads/StateMark';
import { plain, text } from '../threads/teamArgs';
import type { ThreadItem } from '../threads/useThreads';
import { readAssistant, NO_BRAND } from '../workflows/store';
import { dropNote, keepNote, providerOf, sameNote, staysHere } from './buddy';
import { handOff } from './handOff';

const LISTED = 20;
const TOOLS: ReadonlySet<string> = new Set([
  'keep_note',
  'drop_note',
  'list_work',
  'read_work',
  'tell_brandy',
]);

export const isForBuddy = ({ tool }: Pick<TeamRequest, 'tool'>) => TOOLS.has(tool);

interface Work {
  threads: ThreadItem[];
  places: { id: string; name: string }[];
  /** The brand or project on screen. */
  placeId: string;
}

let work: Work = { threads: [], places: [], placeId: NO_BRAND };
/** The host keeps this up to date, so Buddy sees the same as the user. */
export const setWork = (now: Work) => void (work = now);

/** What ran only on this computer is not told to a model that runs elsewhere. */
export const mayTell = (provider: string | null | undefined, buddyIsHere: boolean) =>
  buddyIsHere || (!!provider && !staysHere(provider));

export function listWork({ threads, places }: Omit<Work, 'placeId'>, buddyIsHere: boolean): string {
  const open = threads.filter(({ group }) => group !== 'resolved').slice(0, LISTED);
  const told = open.filter(({ session }) => mayTell(session?.providerId, buddyIsHere));
  const rows = told.map(({ id, title, agent, group, line, placeId }) => {
    const place = places.find((one) => one.id === placeId)?.name;
    const about = [agent || 'Brandy', place].filter(Boolean).join(', ');
    return `- ${title} (id ${id}, ${about}): ${STATES[group]}. ${line}`;
  });
  const hidden = open.length - told.length;
  if (hidden > 0) {
    rows.push(
      `- ${hidden} more that ran on this computer, or have just begun. You can not see them, because you run online.`
    );
  }
  return rows.join('\n') || 'There are no open threads.';
}

function findWork(wanted: string): ThreadItem {
  const { threads } = work;
  const found =
    threads.find(({ id }) => id === wanted) ??
    threads.find(({ title }) => plain(title) === plain(wanted)) ??
    threads.find(({ title }) => plain(title).includes(plain(wanted)));
  if (!found) throw new Error(`There is no thread "${wanted}". See them with buddy__list_work.`);
  return found;
}

function placeNamed(wanted: string): string {
  if (!wanted) return work.placeId;
  const place = work.places.find(({ name }) => plain(name) === plain(wanted));
  if (!place) {
    const names = work.places.map(({ name }) => name).join(', ');
    throw new Error(`There is no brand "${wanted}" here. ${names && `These are: ${names}.`}`);
  }
  return place.id;
}

const listOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (one): one is string => typeof one === 'string' && !!one.trim()
  );

export async function answerBuddy({ session, tool, args }: TeamRequest): Promise<TeamReply> {
  const { on, chat, notes } = await readAssistant();
  if (!on || session !== chat) throw new Error('Only Buddy has this tool, while it is on.');
  const here = staysHere(providerOf(chat));
  switch (tool as string) {
    case 'keep_note':
      await keepNote(text(args.note));
      return { text: 'Kept. The user can read and delete it beside this chat.' };
    case 'drop_note': {
      const wanted = text(args.note);
      const note =
        notes.find((one) => sameNote(one.text, wanted)) ??
        notes.find((one) => plain(one.text).includes(plain(wanted)));
      if (!note) {
        const all = notes.map((one) => `- ${one.text}`).join('\n');
        throw new Error(`There is no such note. These are there:\n${all || 'None.'}`);
      }
      await dropNote(note.id);
      return { text: `Deleted: ${note.text}` };
    }
    case 'list_work':
      return { text: listWork(work, here) };
    case 'read_work': {
      const found = findWork(text(args.thread));
      if (!mayTell(found.session?.providerId, here)) {
        throw new Error(
          'This thread ran on this computer and you run online, so you can not read it. Tell the user to open it.'
        );
      }
      return answerLead(
        { id: '', until: 0, session, tool: 'read_thread', args: { thread: found.id } },
        []
      );
    }
    default: {
      const sent = await handOff(chat, {
        text: text(args.message),
        files: listOf(args.files),
        place: placeNamed(text(args.brand)),
      });
      return {
        text: sent
          ? 'Sent to Brandy, who starts on it now. You do not get the answer here. The app tells the user when it is there.'
          : 'NOT sent yet. Brandy runs online, so this text would leave the computer and the user decides. Tell them it is ready and goes out when they press Send beside this chat.',
      };
    }
  }
}
