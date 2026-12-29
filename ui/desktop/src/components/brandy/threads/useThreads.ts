import { useMemo } from 'react';
import type { SessionListItem } from '../../../acp/sessions';
import type { Ask, Brand, Project } from '../../../brandy/api';
import { sessionActivityAt } from '../../../utils/dateUtils';
import { askTitle } from '../AskHost';
import { useAsks } from '../asks';
import { sameFor } from '../sameFor';
import { WHAT_WENT_WRONG } from '../job/trouble';
import { placeOfJob } from '../jobs';
import { useHere } from '../space/here';
import { useAutomationRows, type AutomationResult } from '../workflows/automationRows';
import { NO_BRAND, useRuns, useThreadNotes } from '../workflows/store';
import type { WorkflowRun } from '../workflows/types';
import { onlyFileNames } from './fileNames';
import { isLeftOver, LEFT_OVER, WAITS_FOR_THREAD } from './leftOver';
import { parseFromLead, parseFromThread } from './role';
import { useSessions } from './sessions';
import { useStatuses, type ThreadStatus } from './status';
import type { Space, ThreadNote } from './types';

/** Ready for review: it finished and the user has not looked at it since. */
export type ThreadGroup = 'working' | 'waiting' | 'review' | 'idle' | 'resolved';

export interface ThreadItem {
  id: string;
  title: string;
  /** Empty for Brandy. */
  agent: string;
  /** What goes on in it, in one line. */
  line: string;
  at: number;
  group: ThreadGroup;
  unread: boolean;
  /** The brand or project it belongs to. Undefined for one that started outside of them. */
  placeId?: string;
  /** Missing until the engine has saved its first message. */
  session?: SessionListItem;
  /** What an automation did by itself. */
  result?: AutomationResult;
}

interface Facts {
  note: ThreadNote | undefined;
  status: ThreadStatus | undefined;
  ask: string | undefined;
  run: WorkflowRun | undefined;
  result: AutomationResult | undefined;
}

const SUM_UP = '/compact';

/** The start of an answer as plain words. The engine cuts it off, also in the middle of a link. */
export const firstLine = (text: string) =>
  onlyFileNames(
    text.trim() === SUM_UP
      ? 'Summed up the older part'
      : (parseFromLead(text) ?? parseFromThread(text)?.text ?? text)
  )
    .replace(/!?\[([^\]]*)\](?:\([^)]*\)?|$)/g, '$1')
    .replace(/(^|\s)\|[^\n]*\|\s*:?-{2,}[\s\S]*$/, '$1')
    .replace(/^\s*\|.*$/gm, '')
    .replace(/:\s*$/, '')
    .replace(/(^|[.:!?]\s+)[-+•]\s+/gm, '$1')
    .replace(/\s[-+•]\s*…$/, '…')
    .replace(/[#*_`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function whatGoesOn({
  note,
  status,
  ask,
  run,
  result,
}: Facts): { group: ThreadGroup; line: string } | null {
  if (ask) return { group: 'waiting', line: ask };
  if (status?.state === 'waiting') return { group: 'waiting', line: 'Needs your answer' };
  if (status?.state === 'working') {
    return { group: 'working', line: status.doing || 'Working on it' };
  }
  if (isLeftOver(note)) return { group: 'waiting', line: LEFT_OVER };
  if (note?.awaits) return { group: 'working', line: WAITS_FOR_THREAD };
  if (note?.task) return { group: 'working', line: 'Waits for its turn' };
  if (status?.state === 'error') return { group: 'waiting', line: 'It stopped and needs a look' };
  if (run?.status === 'waiting') {
    return {
      group: 'waiting',
      line: `Step ${run.current + 1} of ${run.steps.length} needs your OK`,
    };
  }
  if (run?.status === 'stuck') {
    return { group: 'waiting', line: `Stopped at step ${run.current + 1} and needs a look` };
  }
  if (result?.stopped && result.unread) {
    return { group: 'waiting', line: `It stopped. ${WHAT_WENT_WRONG[result.stopped]}` };
  }
  return null;
}

const threadsOf = sameFor(
  (
    brand: Brand | undefined,
    places: (Brand | Project)[],
    chats: Space['chats'],
    sessions: SessionListItem[] | null,
    notes: Record<string, ThreadNote>,
    statuses: ReadonlyMap<string, ThreadStatus>,
    asks: Ask[],
    runs: WorkflowRun[],
    results: AutomationResult[]
  ): ThreadItem[] => {
    // Work from before the first brand moves in with it, the main chat of that time as a thread.
    const known = new Set([...(brand ? [] : [NO_BRAND]), ...places.map(({ id }) => id)]);
    const leads = new Set([...known].map((id) => chats[id]));
    const listed = new Map((sessions ?? []).map((session) => [session.id, session]));
    const placeOf = (id: string) => {
      const owner = notes[id]?.brand;
      if (owner && known.has(owner)) return owner;
      return listed.has(id) ? placeOfJob(listed.get(id)!, places) : undefined;
    };
    // A thread that has just begun is not in the engine's list yet.
    const begun = Object.keys(notes).filter(
      (id) => !listed.has(id) && (notes[id].task || statuses.has(id))
    );

    return [...listed.keys(), ...begun]
      .filter((id) => !leads.has(id))
      .map((id): ThreadItem => {
        const session = listed.get(id);
        const note = notes[id];
        const run = runs.find(({ sessionId }) => sessionId === id);
        const ask = asks.find(({ sessionId }) => sessionId === id);
        const result = results.find((item) => item.session.sessionId === id);
        const status = statuses.get(id);
        const unread = !!note?.unread || !!result?.unread;
        const now = whatGoesOn({ note, status, ask: ask && askTitle(ask), run, result });
        return {
          id,
          title: session?.userSetName
            ? session.name
            : onlyFileNames(note?.title || session?.name || 'New thread'),
          agent:
            note?.agent ?? result?.row.automation.agent ?? run?.steps[run.current]?.agent ?? '',
          line: now?.line ?? firstLine(session?.lastMessageSnippet ?? ''),
          at: Date.parse(session ? sessionActivityAt(session) : (note?.createdAt ?? '')) || 0,
          group: now?.group ?? (note?.resolved ? 'resolved' : unread ? 'review' : 'idle'),
          unread,
          placeId: placeOf(id),
          session,
          result,
        };
      })
      .sort((a, b) => b.at - a.at);
  }
);

/** The threads of all brands and projects, whatever started them. The main chats are not among them. */
export function useEveryThread() {
  const { brand, places, chats } = useHere();
  const { items: sessions, error } = useSessions();
  const { results } = useAutomationRows();
  const threads = threadsOf(
    brand,
    places,
    chats,
    sessions,
    useThreadNotes(),
    useStatuses(),
    useAsks(),
    useRuns(),
    results
  );
  return { threads, loading: sessions === null && !error, error };
}

/** Those of the brand or project on screen. */
export function useThreads() {
  const { placeId, places } = useHere();
  const every = useEveryThread();
  const threads = useMemo(
    () =>
      every.threads.filter((thread) => {
        if (thread.placeId) return thread.placeId === placeId;
        return !!thread.session || places.length < 2;
      }),
    [every.threads, placeId, places]
  );
  return { ...every, threads };
}
