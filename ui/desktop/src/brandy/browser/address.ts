import type { BrowserProblem } from '../api';

const SEARCH = 'https://www.google.com/search?q=';
/** A name with a dot, this computer, or numbers, each with a port and a path if need be. */
const HOST = /^(?:localhost|\[[0-9a-f:]+\]|[^\s/:?#]+\.[^\s/:?#]+)(?::\d+)?(?:[/?#]\S*)?$/i;
const NEAR = /^(?:localhost|127\.|10\.|192\.168\.|\[|[^/:]+\.(?:local|test|localhost)(?:[:/]|$))/i;

const isWeb = (address: string) => /^https?:\/\/[^\s/]/i.test(address);

export function webAddress(address: string): string | null {
  try {
    return isWeb(address) ? new URL(address).href : null;
  } catch {
    return null;
  }
}

/** Where to go for what the user typed: an address, or a search for it. */
export function addressOf(typed: string): string {
  const text = typed.trim();
  const full = HOST.test(text) ? `${NEAR.test(text) ? 'http' : 'https'}://${text}` : text;
  return webAddress(full) ?? SEARCH + encodeURIComponent(text);
}

/** Numbers of Chromium: https://source.chromium.org/chromium/chromium/src/+/main:net/base/net_error_list.h */
export function problemOf(code: number): BrowserProblem {
  if (code === -106 || code === -21) return 'offline';
  if (code === -105 || code === -137 || code === -300) return 'address';
  if (code <= -200 && code > -300) return 'unsafe';
  return 'other';
}

/** The same browser as Chrome to websites, without the names of this app in it. */
export const plainAgent = (agent: string): string =>
  agent
    .split(/ (?![^(]*\))/)
    .filter((part) => /^(Mozilla|AppleWebKit|Chrome|Safari)\/|^\(/.test(part))
    .join(' ');
