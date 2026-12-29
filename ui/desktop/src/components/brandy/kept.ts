import { useCallback, useState, useSyncExternalStore, type SetStateAction } from 'react';

const kept = new Map<string, unknown>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function keep<T>(key: string, value: T): void {
  if (kept.has(key) && Object.is(kept.get(key), value)) return;
  kept.set(key, value);
  listeners.forEach((listener) => listener());
}

/**
 * Like useState, for what a screen reads from somewhere slow. The value outlives the screen, so
 * the next visit shows what was there last while the screen reads it again.
 */
export function useKept<T>(key: string, first: T) {
  const [start] = useState(first);
  const value = useSyncExternalStore(subscribe, () =>
    kept.has(key) ? (kept.get(key) as T) : start
  );
  const set = useCallback(
    (next: SetStateAction<T>) => {
      const before = kept.has(key) ? (kept.get(key) as T) : start;
      keep(key, next instanceof Function ? next(before) : next);
    },
    [key, start]
  );
  return [value, set] as const;
}

export const hasKept = (key: string) => kept.has(key);

export const forgetKept = () => kept.clear();
