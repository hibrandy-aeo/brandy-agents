import type { ChromeState } from '../../../brandy/api';
import { live } from '../live';

/** The engine's key for the tools that work on websites, in the Browser tab and in the user's Chrome. */
export const CHROME = 'chrome';

const chrome = live<ChromeState | null>(null, (set) => {
  void window.electron.brandy.chrome.state().then(set);
  return window.electron.brandy.chrome.onChange(set);
});

export const useChrome = chrome.useValue;

export async function changeChrome(change: () => Promise<void>): Promise<void> {
  await change();
  chrome.set(await window.electron.brandy.chrome.state());
}
