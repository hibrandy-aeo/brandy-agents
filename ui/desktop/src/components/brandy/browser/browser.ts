import type { BrowserProblem, BrowserState } from '../../../brandy/api';
import { live } from '../live';
import { suggestText } from '../space/ask';
import { showTab } from '../space/panel';

const api = window.electron.brandy.browser;

const known = live<BrowserState>({ tabs: [], front: null }, (set) => {
  void api.state().then(set);
  return api.onChange(set);
});

export const useBrowser = known.useValue;

export async function openInBrowser(address = ''): Promise<void> {
  await api.open(address);
  showTab('browser');
}

/** The tab that is open there already, or a new one. */
export async function toBrowser(): Promise<void> {
  if ((await api.state()).tabs.length === 0) await api.open();
  showTab('browser');
}

export async function showAgentsTab(id: number): Promise<void> {
  await api.move(id, 'front');
  showTab('browser');
}

/** Hands the tab over and leaves the question to the user. */
export async function askAbout(
  { id, title, url }: { id: number; title: string; url: string },
  part = ''
): Promise<void> {
  await api.share(id, true);
  const quote = part && `\n\n${part.replace(/^/gm, '> ')}`;
  suggestText(`In browser tab ${id} is “${title || url}” (${url}).${quote}\n\n`);
}

/** The short form of an address, for reading. */
export const shortAddress = (url: string): string =>
  url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export const PROBLEMS: Record<BrowserProblem, { title: string; text: string }> = {
  offline: { title: 'No internet', text: 'Check the connection of this computer.' },
  address: {
    title: 'No website at this address',
    text: 'Check it for typing mistakes, or search for the name instead.',
  },
  unsafe: {
    title: 'This connection is not private',
    text: 'The site can’t prove that it is the real one, so the page was not opened.',
  },
  crashed: { title: 'This page stopped', text: 'Load it again to go on.' },
  other: {
    title: 'This page did not open',
    text: 'The site may be busy. Try it again in a moment.',
  },
};
