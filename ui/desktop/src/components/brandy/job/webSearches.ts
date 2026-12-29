import type { WebSearch } from '../../../brandy/api';
import { live } from '../live';

/** ChatGPT searches on its side, so the conversation has no line for it. */
const now = live<WebSearch | null>(null, (set) => window.electron.brandy.onWebSearch(set));

const siteOf = (address: string) => {
  try {
    return new URL(address).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

export function useSearching(sessionId: string): string | null {
  const search = now.useValue();
  if (!search || search.done || search.session !== sessionId) return null;
  if (search.page) return `Reading ${siteOf(search.page) || 'a web page'}`;
  return search.words ? `Searching the web for “${search.words}”` : 'Searching the web';
}
