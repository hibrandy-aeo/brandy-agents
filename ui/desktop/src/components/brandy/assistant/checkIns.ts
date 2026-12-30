import { useMemo } from 'react';
import type { Ask, PlanLimit } from '../../../brandy/api';
import { askTitle } from '../AskHost';
import { useAsks } from '../asks';
import { sameFor } from '../sameFor';
import { useHere } from '../space/here';
import { useEveryThread, type ThreadItem } from '../threads/useThreads';
import { NEARLY_USED_UP } from '../usage/UsageCard';
import { resets } from '../usage/limits';
import { useKept } from '../kept';
import { useAssistant, useThreadNotes } from '../workflows/store';
import type { Assistant, HandOff } from './types';

export interface CheckIn {
  id: string;
  /** `need` can't go on without the user. */
  kind: 'need' | 'ready' | 'news';
  title: string;
  line: string;
  /** The thread that a click opens. */
  thread?: string;
  /** The place whose main chat a click opens. */
  place?: string;
  /** A page that a click opens. */
  path?: string;
  handOff?: HandOff;
}

export const PLAN_KEY = 'buddy plans';
export interface PlanNow extends PlanLimit {
  service: string;
}

interface Place {
  id: string;
  name: string;
}

const READY = 8;

/** Everything that Buddy tells the user. Worked out from what the app knows, without a model. */
export function checkInsOf(
  { on, handOffs }: Pick<Assistant, 'on' | 'handOffs'>,
  threads: ThreadItem[],
  asks: Pick<Ask, 'sessionId' | 'kind' | 'source' | 'tool'>[],
  chats: Record<string, string>,
  places: Place[],
  plans: PlanNow[]
): CheckIn[] {
  if (!on) return [];
  const nameOf = (id?: string) => places.find((place) => place.id === id)?.name;
  const of = (kind: 'need' | 'ready') => (thread: ThreadItem) => ({
    id: thread.id,
    kind,
    title: thread.title,
    line:
      kind === 'need'
        ? thread.line
        : `${thread.agent || 'Brandy'} ${thread.agent?.includes(', ') ? 'are' : 'is'} done.`,
    thread: thread.id,
  });
  const leads = Object.entries(chats).flatMap(([place, chat]) => {
    const ask = asks.find(({ sessionId }) => sessionId === chat);
    const title = nameOf(place) ? `Brandy, ${nameOf(place)}` : 'Brandy';
    return ask ? [{ id: chat, kind: 'need' as const, title, line: askTitle(ask), place }] : [];
  });
  const passed = handOffs.flatMap((one): CheckIn[] => {
    if (one.state === 'ask') {
      return [
        { id: one.id, kind: 'need', title: 'Send this to Brandy?', line: one.text, handOff: one },
      ];
    }
    if (one.state !== 'answered') return [];
    return [
      {
        id: one.id,
        kind: 'news',
        title: 'Brandy has answered',
        line: one.text,
        place: one.place,
        handOff: one,
      },
    ];
  });
  const full = plans
    .filter(({ used }) => used >= NEARLY_USED_UP)
    .map(({ service, name, used, resetsAt }) => ({
      id: `${service} ${name}`,
      kind: 'news' as const,
      title: `${Math.round(used)}% of your ${service} plan is used`,
      line: `${name}${resetsAt ? `, ${resets(resetsAt)}` : ''}.`,
      path: '/settings?section=usage',
    }));
  return [
    ...passed.filter(({ kind }) => kind === 'need'),
    ...leads,
    ...threads.filter(({ group }) => group === 'waiting').map(of('need')),
    ...passed.filter(({ kind }) => kind === 'news'),
    ...threads
      .filter(({ group }) => group === 'review')
      .slice(0, READY)
      .map(of('ready')),
    ...full,
  ];
}

const NO_PLANS: PlanNow[] = [];
const once = sameFor(checkInsOf);

/** Without the conversations with Buddy itself. */
export function useWork() {
  const { threads } = useEveryThread();
  const notes = useThreadNotes();
  return useMemo(() => threads.filter(({ id }) => !notes[id]?.assistant), [threads, notes]);
}

export function useCheckIns(): CheckIn[] {
  const { places, chats } = useHere();
  const [plans] = useKept(PLAN_KEY, NO_PLANS);
  return once(useAssistant(), useWork(), useAsks(), chats, places, plans);
}

/** How many things can't go on without the user, a question of Buddy itself too. For the dot in the sidebar. */
export function useAssistantBadge(): number {
  const { on, chat } = useAssistant();
  const asks = useAsks();
  const need = useCheckIns().filter(({ kind }) => kind === 'need').length;
  return need + (on && asks.some(({ sessionId }) => sessionId === chat) ? 1 : 0);
}
