import { useCallback, useEffect } from 'react';
import type { SettingKey, Settings } from '../../../utils/settings';
import { useConfig } from '../../ConfigContext';
import { useKept } from '../kept';

/** A setting of the app itself. Null until it is read. */
export function useAppSetting<K extends SettingKey>(key: K) {
  const [value, setValue] = useKept<Settings[K] | null>(`app ${key}`, null);
  useEffect(() => {
    void window.electron.getSetting(key).then(setValue);
  }, [key, setValue]);
  const save = useCallback(
    async (next: Settings[K]) => {
      setValue(next);
      await window.electron.setSetting(key, next);
    },
    [key, setValue]
  );
  return [value, save] as const;
}

/** A setting of the engine. Null until it is read, or when nothing was ever saved. */
export function useEngineSetting<T extends string | number | boolean>(key: string) {
  const { read, upsert, remove } = useConfig();
  const [value, setValue] = useKept<T | null>(`engine ${key}`, null);
  const [ready, setReady] = useKept(`engine ${key} is read`, false);
  useEffect(() => {
    void read(key, false).then((saved) => {
      setValue((saved as T) ?? null);
      setReady(true);
    });
  }, [key, read, setValue, setReady]);
  const save = useCallback(
    async (next: T | null) => {
      setValue(next);
      if (next === null) await remove(key, false);
      else await upsert(key, next, false);
    },
    [key, remove, upsert, setValue]
  );
  return { value, ready, save };
}
