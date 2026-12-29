import { useSyncExternalStore } from 'react';

/**
 * A value that several screens show at once, such as the pending questions of the agents.
 * It is fetched once for all of them, and only while somebody looks at it.
 */
export function live<T>(first: T, start: (set: (value: T) => void) => () => void) {
  let value = first;
  let stop: (() => void) | null = null;
  const listeners = new Set<() => void>();

  const set = (next: T) => {
    value = next;
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    stop ??= start(set);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stop?.();
        stop = null;
      }
    };
  };

  const get = () => value;
  const useValue = () => useSyncExternalStore(subscribe, get);
  return { get, set, useValue };
}
