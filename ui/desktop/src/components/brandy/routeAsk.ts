import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

/** Runs once for every navigation that carries a wish, also when the page is already open. */
export function useRouteAsk<T extends object>(run: (ask: T) => void): void {
  const { state, key } = useLocation();
  const done = useRef('');
  useEffect(() => {
    if (!state || done.current === key) return;
    done.current = key;
    run(state as T);
  });
}
