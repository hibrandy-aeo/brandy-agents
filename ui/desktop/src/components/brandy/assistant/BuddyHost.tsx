import { useEffect, useEffectEvent, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { ChatGptUseState, ClaudeGauge } from '../../../brandy/api';
import { AppEvents } from '../../../constants/events';
import { keep } from '../kept';
import { useHere } from '../space/here';
import { onThreadFinished } from '../threads/status';
import { changeAssistant, readAssistant, useAssistant } from '../workflows/store';
import { BUDDY_PATH } from './buddy';
import { PLAN_KEY, useCheckIns, useWork, type CheckIn, type PlanNow } from './checkIns';
import { onLeadFinished } from './handOff';
import { setWork } from './work';

const LOOK_EVERY_MS = 60_000;
const PLANS_EVERY = 5;
const WAITED_MS = 10 * 60_000;
const MORNING = 8;
const LEADER = 'brandy-buddy';

async function lookAtPlans(chat: string): Promise<void> {
  const [claude, chatgpt] = await Promise.all([
    window.electron.brandy.claude
      .gauge(chat)
      .catch((): ClaudeGauge => ({ room: null, limits: [] })),
    window.electron.brandy.chatgpt
      .use(chat)
      .catch((): ChatGptUseState => ({ steps: 0, here: 0, limits: [] })),
  ]);
  const of = (service: string, limits: ClaudeGauge['limits']): PlanNow[] =>
    limits.map((limit) => ({ ...limit, service }));
  keep(PLAN_KEY, [...of('Claude', claude.limits), ...of('ChatGPT', chatgpt.limits)]);
}

const count = (items: CheckIn[], kind: CheckIn['kind'], one: string, more: string) => {
  const many = items.filter((item) => item.kind === kind).length;
  return many > 0 && `${many} ${many === 1 ? one : more}`;
};

export function briefOf(items: CheckIn[]): string {
  return [
    count(items, 'need', 'thing needs you', 'things need you'),
    count(items, 'ready', 'is ready for review', 'are ready for review'),
  ]
    .filter(Boolean)
    .join(', ');
}

/** What Buddy does while nobody looks at it. All of it is plain code, no model has a part in it. */
export function BuddyHost() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { on, chat } = useAssistant();
  const items = useCheckIns();
  const threads = useWork();
  const { places, placeId } = useHere();
  const waiting = useRef(new Map<string, { since: number; told: boolean }>());
  const turn = useRef(0);

  useEffect(() => setWork({ threads, places, placeId }), [threads, places, placeId]);

  // A link to this chat, for example from a notification, leads to its own page.
  useEffect(() => {
    if (chat && pathname === '/pair' && new URLSearchParams(search).get('resumeSessionId') === chat)
      void navigate(BUDDY_PATH, { replace: true });
  }, [chat, pathname, search, navigate]);

  useEffect(() => onThreadFinished((id) => void onLeadFinished(id)), []);

  useEffect(() => {
    const onDeleted = async (event: Event) => {
      const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;
      const now = await readAssistant();
      if (now.chat !== sessionId && !now.handOffs.some(({ lead }) => lead === sessionId)) return;
      await changeAssistant((all) => ({
        ...all,
        chat: all.chat === sessionId ? '' : all.chat,
        handOffs: all.handOffs.filter(({ lead }) => lead !== sessionId),
      }));
    };
    window.addEventListener(AppEvents.SESSION_DELETED, onDeleted);
    return () => window.removeEventListener(AppEvents.SESSION_DELETED, onDeleted);
  }, []);

  const speak = useEffectEvent(async () => {
    const { desktop, briefed } = await readAssistant();
    const now = Date.now();
    const need = items.filter(({ kind }) => kind === 'need');
    const known = waiting.current;
    for (const id of known.keys()) if (!need.some((item) => item.id === id)) known.delete(id);
    for (const { id } of need) if (!known.has(id)) known.set(id, { since: now, told: false });
    const say = (title: string, body: string) =>
      window.electron.brandy.notify({ kind: 'needs', title, body, route: BUDDY_PATH });
    const away = !document.hasFocus();

    const today = new Date().toDateString();
    if (briefed !== today && new Date().getHours() >= MORNING) {
      await changeAssistant((all) => ({ ...all, briefed: today }));
      const brief = briefOf(items);
      if (desktop && away && brief) {
        known.forEach((one) => (one.told = true));
        await say('Buddy: your day', `${brief}.`);
        return;
      }
    }
    const late = need.filter(({ id }) => {
      const one = known.get(id)!;
      return !one.told && now - one.since >= WAITED_MS;
    });
    if (late.length === 0) return;
    late.forEach(({ id }) => (known.get(id)!.told = true));
    if (desktop && away) {
      await say(
        late.length === 1
          ? 'Buddy: this still waits for you'
          : `Buddy: ${late.length} things wait for you`,
        late.length === 1
          ? `${late[0].title}. ${late[0].line}`
          : late.map(({ title }) => title).join(', ')
      );
    }
  });

  const look = useEffectEvent(async () => {
    if (turn.current++ % PLANS_EVERY === 0) await lookAtPlans(chat);
    // With several windows open, only one of them speaks.
    await navigator.locks.request(LEADER, { ifAvailable: true }, async (lock) => {
      if (lock) await speak();
    });
  });

  useEffect(() => {
    if (!on) return;
    const run = () =>
      void look().catch((error) => console.error('[Brandy] Buddy could not look around:', error));
    run();
    const timer = window.setInterval(run, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [on]);

  return null;
}
