import type { ChromeState } from '../../../brandy/api';
import type { ExtensionConfig } from '../../../types/extensions';
import { live } from '../live';

/** The engine's key for the tools that work in the user's Chrome. */
export const CHROME = 'chrome';

export const CHROME_TOOLS: ExtensionConfig = {
  type: 'stdio',
  name: 'Chrome',
  description:
    'Work in the user’s Chrome, in tabs of its own, on the sites where they are signed in',
  cmd: 'brandy-tools',
  args: ['chrome'],
  envs: {},
  env_keys: [],
  // A question to the user can wait for 15 minutes.
  timeout: 1200,
};

const chrome = live<ChromeState | null>(null, (set) => {
  void window.electron.brandy.chrome.state().then(set);
  return window.electron.brandy.chrome.onChange(set);
});

export const useChrome = chrome.useValue;

export async function changeChrome(change: () => Promise<void>): Promise<void> {
  await change();
  chrome.set(await window.electron.brandy.chrome.state());
}
