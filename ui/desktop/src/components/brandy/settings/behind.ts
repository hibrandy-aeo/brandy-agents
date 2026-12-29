import { useRef } from 'react';
import type { Location } from 'react-router';

/** Pages that moved into the settings, and only send the user there. */
export const MOVED = { '/memory': 'memory', '/guardrails': 'guardrails' } as const;

const START: Location = { pathname: '/', search: '', hash: '', state: null, key: 'default' };

export interface Behind {
  location: Location;
  /** Its place in the history of the window. */
  index: number;
}

/** The page that stays on screen while the settings are open over it. */
export function useBehind(location: Location): { behind: Behind; inSettings: boolean } {
  const last = useRef<Behind>({ location: START, index: 0 });
  const inSettings = location.pathname === '/settings';
  if (!inSettings && !(location.pathname in MOVED)) {
    last.current = { location, index: window.history.state?.idx ?? 0 };
  }
  return { behind: last.current, inSettings };
}
