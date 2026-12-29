import { useCallback, useEffect, useState } from 'react';
import type { InstalledPlugin, Market } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { useKept } from '../kept';

export function usePlugins() {
  const { read, upsert } = useConfig();
  const [plugins, setPlugins] = useKept<InstalledPlugin[] | null>('plugins', null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setPlugins(await window.electron.brandy.plugins.list());
    } catch (e) {
      setError(errorMessage(e, 'Could not read your plugins.'));
    }
  }, [setPlugins]);
  useEffect(() => void load(), [load]);

  const remove = async (plugin: InstalledPlugin): Promise<boolean> => {
    try {
      await window.electron.brandy.plugins.remove(plugin.name);
      const { [plugin.name]: gone, ...others } = ((await read('plugins', false)) ?? {}) as Record<
        string,
        unknown
      >;
      if (gone) await upsert('plugins', others, false);
      await load();
      return true;
    } catch (e) {
      toastError({ title: 'Could not remove the plugin', msg: errorMessage(e, 'Try again.') });
      return false;
    }
  };

  return { plugins, error, load, remove };
}

export function useMarkets() {
  const [markets, setMarkets] = useKept<Market[]>('markets', []);
  const load = useCallback(
    () =>
      window.electron.brandy.plugins
        .markets()
        .then(setMarkets)
        .catch((e) => console.warn('[Brandy] Could not read the marketplaces:', e)),
    [setMarkets]
  );
  useEffect(() => void load(), [load]);
  return { markets, load };
}
