import { useCallback, useEffect, useRef, useState } from 'react';
import { acpListSessions, type SessionListItem } from '../../../acp/sessions';
import { AppEvents } from '../../../constants/events';
import { errorMessage } from '../../../utils/conversionUtils';
import { live } from '../live';
import { onThreadFinished } from './status';

const SETTLE_MS = 250;
/** The engine lists a new chat once its first message is saved, which takes a moment. */
const LOOK_AGAIN_MS = [1200, 4000];

async function everySession(keyword: string, stopped: () => boolean): Promise<SessionListItem[]> {
  const all = new Map<string, SessionListItem>();
  let cursor: string | undefined;
  do {
    const page = await acpListSessions(cursor, { keyword, includeAcp: false });
    page.sessions.forEach((session) => all.set(session.id, session));
    cursor = page.nextCursor ?? undefined;
  } while (cursor && !stopped());
  return [...all.values()];
}

export const loadSessions = () => everySession('', () => false);

const CHANGES = [AppEvents.SESSION_RENAMED, AppEvents.SESSION_DELETED, AppEvents.SESSION_CREATED];

function onSessionsChanged(listener: () => void): () => void {
  CHANGES.forEach((change) => window.addEventListener(change, listener));
  const stopFinished = onThreadFinished(listener);
  return () => {
    CHANGES.forEach((change) => window.removeEventListener(change, listener));
    stopFinished();
  };
}

interface Sessions {
  items: SessionListItem[] | null;
  error: string;
}

let reload = () => {};

const sessions = live<Sessions>({ items: null, error: '' }, (set) => {
  let turn = 0;
  let timers: number[] = [];

  const load = async () => {
    const mine = ++turn;
    try {
      const items = await everySession('', () => mine !== turn);
      if (mine === turn) set({ items, error: '' });
    } catch (error) {
      if (mine === turn) {
        set({ ...sessions.get(), error: errorMessage(error, 'Could not load your threads.') });
      }
    }
  };

  const soon = () => {
    timers.forEach(window.clearTimeout);
    timers = [SETTLE_MS, ...LOOK_AGAIN_MS].map((ms) => window.setTimeout(() => void load(), ms));
  };

  reload = () => void load();
  reload();
  const stop = onSessionsChanged(soon);
  return () => {
    turn++;
    timers.forEach(window.clearTimeout);
    stop();
  };
});

export const useSessions = sessions.useValue;
export const reloadSessions = () => reload();

/** The search of the engine, which also looks inside the conversations. Null while there is none. */
export function useFoundSessions(query: string) {
  const [found, setFound] = useState<SessionListItem[] | null>(null);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const search = useCallback(async () => {
    const mine = ++turn.current;
    if (!query) {
      setFound(null);
      setError('');
      return;
    }
    try {
      const items = await everySession(query, () => mine !== turn.current);
      if (mine !== turn.current) return;
      setFound(items);
      setError('');
    } catch (e) {
      if (mine === turn.current) setError(errorMessage(e, 'The search did not work.'));
    }
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void search(), query ? SETTLE_MS : 0);
    return () => window.clearTimeout(timer);
  }, [search, query]);

  return { found, error, search };
}
