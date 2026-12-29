import type { SiteText } from './api';

const MAX_HTML = 2 * 1024 * 1024;
const MAX_TEXT = 7000;
const ABOUT = /href=["']([^"'#?]*\/(?:about|about-us|company|product|pricing|services)\/?)["']/gi;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const decode = (text: string) =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
    .replace(/&(\w+);/g, (whole, name) => ENTITIES[name] ?? whole);

const first = (html: string, pattern: RegExp) => decode(html.match(pattern)?.[1] ?? '').trim();

export function siteText(html: string): SiteText {
  const text = html
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(p|div|li|h[1-6]|section|br|tr|header|footer|article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return {
    title: first(html, /<title[^>]*>([\s\S]*?)<\/title>/i).replace(/\s+/g, ' '),
    description:
      first(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      first(html, /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i),
    text: decode(text)
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line, index, all) => line.length > 2 && all.indexOf(line) === index)
      .join('\n'),
  };
}

export function siteAddress(input: string): string {
  const url = new URL(
    /^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`
  );
  if (!url.hostname.includes('.')) throw new Error('Enter a website address like example.com.');
  return url.href;
}

/** The words on a website's front page and on up to two pages that say what the business does. */
export async function readSite(
  input: string,
  fetchUrl: (url: string) => Promise<Response>
): Promise<SiteText> {
  const address = siteAddress(input);
  const load = async (url: string) => {
    const response = await fetchUrl(url);
    if (!response.ok)
      throw new Error(`The website answered ${response.status}. Check the address.`);
    return (await response.text()).slice(0, MAX_HTML);
  };
  const html = await load(address);
  const home = siteText(html);
  const links = [...html.matchAll(ABOUT)]
    .map(([, link]) => new URL(link, address))
    .filter((url) => url.hostname === new URL(address).hostname)
    .map((url) => url.href);
  const more = await Promise.all(
    [...new Set(links)].slice(0, 2).map((url) =>
      load(url)
        .then((page) => siteText(page).text)
        .catch(() => '')
    )
  );
  return { ...home, text: [home.text, ...more].join('\n').slice(0, MAX_TEXT) };
}
