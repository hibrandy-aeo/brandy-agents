import { getConfiguredExtensions, setConfigExtensionEnabled } from '../../../acp/extensions';
import { nameToKey } from '../../settings/extensions/utils';

// Every tool is text that the model has to read and choose from. Small models lose their way in a
// long list, so these rest while a local model does the work.
const EXTRAS = ['apps', 'autovisualiser', 'chatrecall', 'extensionmanager', 'summon', 'todo'];
const RESTING = 'brandy.restingTools';

const resting = (): string[] | null =>
  JSON.parse(window.localStorage.getItem(RESTING) ?? 'null') as string[] | null;

export const forgetRestingTools = () => window.localStorage.removeItem(RESTING);

/** Once per switch, so a tool that the user turns back on stays on. Returns whether it changed any. */
export async function fitTools(local: boolean): Promise<boolean> {
  const before = resting();
  if (local === (before !== null)) return false;

  try {
    let keys = before ?? [];
    if (local) {
      const { extensions } = await getConfiguredExtensions();
      const on = extensions
        .filter(({ enabled }) => enabled)
        .map(({ configKey, name }) => configKey ?? nameToKey(name));
      // Another window may have just done this.
      keys = [...new Set([...(resting() ?? []), ...on.filter((key) => EXTRAS.includes(key))])];
      window.localStorage.setItem(RESTING, JSON.stringify(keys));
    } else {
      window.localStorage.removeItem(RESTING);
    }
    // One at a time: each call rewrites the same settings file.
    for (const key of keys) await setConfigExtensionEnabled(key, !local);
    return keys.length > 0;
  } catch (error) {
    console.warn('Could not fit the tools to the model:', error);
    return false;
  }
}
