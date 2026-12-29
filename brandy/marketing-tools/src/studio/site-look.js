// Finds the colors and the logo of a brand on its own website.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { challengeSign, get } from '../../vendor/ai-ready-check/fetch.js';
import { pictureSize } from './docx.js';
import { logoColors } from './logo-colors.js';
import { contrast, toHex } from './look.js';

const MAX_LOGO = 2_000_000;
const MAX_SHEETS = 5;

/** Colors that come with a shop system, WordPress or Bootstrap and say nothing about the brand. */
const STOCK = new Set('1990c6 136f99 0693e3 8ed1fc cf2e2e f78da7 ff6900 fcb900 7bdcb5 00d084 9b51e0 eb144c 9900ef 6ec1e4 61ce70 7f54b3 a46497 007cba 0d6efd 0b5ed7 0a58ca 007bff 0069d9 0062cc 0056b3 dc3545 bb2d3b c82333 28a745 198754 157347 ffc107 17a2b8 0dcaf0 6610f2 6f42c1 d63384 e83e8c fd7e14 20c997'.split(' ').map((hex) => `#${hex}`));
const BLACK = '#17171a';

const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined)?.replace(/&amp;/g, '&') ?? '';
const hue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return { h: 0, s: 0, v: max / 255 };
  const d = max - min;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d / max, v: max / 255 };
};
const apart = (a, b) => {
  const d = Math.abs(hue(a).h - hue(b).h);
  return Math.min(d, 360 - d);
};
/** hsl() is how many component libraries write their colors, with or without the function name. */
function fromHsl(value) {
  const m = /^(?:hsla?\()?\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(value);
  if (!m) return '';
  const [h, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100];
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min((n + h / 30) % 12 - 3, 9 - ((n + h / 30) % 12), 1))));
  return `#${[0, 8, 4].map((n) => f(n).toString(16).padStart(2, '0')).join('')}`;
}
const colorIn = (value) => toHex(/#[0-9a-f]{3,8}\b/i.exec(value)?.[0] ?? '') || toHex(/rgba?\([^)]*\)/i.exec(value)?.[0] ?? '') || fromHsl(value.trim());

/** The colors of a site, strongest claim first: what it calls its brand color, then what its buttons use, then what comes up most. */
export function siteColors(html, css) {
  const score = new Map();
  const add = (hex, points) => {
    if (!hex || (STOCK.has(hex) && points < 40)) return;
    const { s, v } = hue(hex);
    if (s < 0.25 || v < 0.2) return;
    score.set(hex, (score.get(hex) ?? 0) + points);
  };
  const all = `${css}\n${[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n')}`;
  for (const tag of html.match(/<meta[^>]+>/gi) ?? []) if (/theme-color|tilecolor/i.test(attr(tag, 'name'))) add(colorIn(attr(tag, 'content')), 40);
  for (const [, name, value] of all.matchAll(/--([\w-]+)\s*:\s*([^;}]{3,80})/g)) {
    if (/^(tw|wp--preset)-/.test(name)) continue;
    const points = /(^|[-_])(brand|primary|main)([-_]|$)(?!.*(foreground|text|contrast|hover|light|dark|\b[1-3]00))/i.test(name) ? 30 : /accent|secondary|cta|button/i.test(name) ? 10 : 0;
    if (points) add(colorIn(value), points);
  }
  for (const [, selector, body] of all.matchAll(/([^{}]{1,200})\{([^{}]*)\}/g)) {
    const points = /\b(btn|button|cta)\b|btn-|button-|cta-/i.test(selector) ? 4 : 0;
    for (const [, value] of body.matchAll(/background(?:-color)?\s*:\s*([^;]+)/gi)) if (points) add(colorIn(value), points);
  }
  const counts = new Map();
  for (const [raw] of `${all}\n${html}`.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const hex = toHex(raw);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  for (const [hex, count] of counts) add(hex, Math.min(12, count));
  const ranked = [...score.entries()].sort((a, b) => b[1] - a[1]);
  const [first, , third] = ranked;
  // A black and white site has no color that stands out. What little it has is the accent.
  if (!first) return { color: all.length > 2000 ? BLACK : '', accent: '' };
  if (first[1] < 6 || third?.[1] === first[1]) return { color: BLACK, accent: first[0] };
  const second = ranked.slice(1).find(([hex, points]) => apart(hex, first[0]) > 35 && points >= Math.max(4, first[1] * 0.12) && contrast(hex, first[0]) > 1.15);
  return { color: first[0], accent: second?.[0] ?? '' };
}

/** Pictures that are likely the logo, the most likely first. */
export function siteLogos(html, base) {
  const found = [];
  const add = (src, points) => {
    if (!src || /^data:/i.test(src)) return;
    try {
      found.push({ url: new URL(src, base).href, points });
    } catch {
      /* not an address */
    }
  };
  for (const [, json] of html.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const logo = /"logo"\s*:\s*(?:"([^"]+)"|\{[^{}]*?"(?:url|contentUrl)"\s*:\s*"([^"]+)")/.exec(json);
    if (logo) add((logo[1] ?? logo[2]).replace(/\\\//g, '/'), 50);
  }
  const top = html.slice(0, Math.max(20_000, html.search(/<\/header>/i) + 9));
  const name = new URL(base).hostname.replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9]/gi, '').toLowerCase();
  for (const tag of top.match(/<img[^>]+>/gi) ?? []) {
    const src = attr(tag, 'src') || attr(tag, 'data-src');
    const about = `${attr(tag, 'class')} ${attr(tag, 'alt')} ${attr(tag, 'id')} ${src.split(/[?#]/)[0].split('/').pop()}`;
    if (/logo|brand/i.test(about) && !/client|partner|customer|payment/i.test(about)) add(src, about.toLowerCase().replace(/[^a-z0-9]/g, '').includes(name) ? 60 : 25);
  }
  // Many sites draw their logo right in the link to the home page.
  const drawn = [...top.matchAll(/<a\s[^>]*href\s*=\s*["']?(?:\/|https?:\/\/[^"'\s\/>]+\/?)["'\s>][^]{0,1500}?(<svg[\s\S]{40,20000}?<\/svg>)/gi)].map((m) => m[1]).find((svg) => /viewBox/i.test(svg) && /<path|<polygon/i.test(svg) && !/<use\b/i.test(svg));
  if (drawn) found.push({ url: `svg:${name}`, points: 35, svg: /\sxmlns=/.test(drawn) ? drawn : drawn.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"') });
  for (const tag of html.match(/<link[^>]+>/gi) ?? []) {
    const rel = attr(tag, 'rel');
    const href = attr(tag, 'href');
    if (/apple-touch-icon/i.test(rel)) add(href, 40);
    else if (/\bicon\b/i.test(rel)) add(href, /\.svg/i.test(href) ? 38 : /192|180|512/.test(attr(tag, 'sizes')) ? 30 : 10);
  }
  return found.sort((a, b) => b.points - a.points).filter((one, i, all) => all.findIndex((other) => other.url === one.url) === i);
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: 'image/*' } });
  if (!response.ok) return null;
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.length || data.length > MAX_LOGO) return null;
  const size = pictureSize(data);
  if (size) return Math.min(size.width, size.height) < 40 ? null : { data, ext: size.type === 'png' ? 'png' : 'jpg' };
  if (/^\s*(<\?xml|<!--|<svg|<!doctype svg)/i.test(data.subarray(0, 400).toString('utf8'))) return { data, ext: 'svg' };
  if (data.subarray(8, 12).toString('latin1') === 'WEBP') return { data, ext: 'webp' };
  return null;
}

export async function lookFromSite(address, { configDir = process.env.BRANDY_CONFIG_DIR } = {}) {
  const url = /^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`;
  const page = await get(url);
  const stopped = challengeSign(page);
  if (!page.ok || stopped) throw new Error(`${url} could not be read${stopped ? `: it shows ${stopped}` : ''}. Ask the user for the main color and a logo file.`);
  const sheets = (page.body.match(/<link[^>]+>/gi) ?? [])
    .filter((tag) => /stylesheet/i.test(attr(tag, 'rel')))
    .map((tag) => new URL(attr(tag, 'href'), page.url).href)
    .filter((href) => !/fonts\.googleapis/.test(href))
    .slice(0, MAX_SHEETS);
  const css = (await Promise.all(sheets.map((href) => get(href, { accept: 'text/css' }).then((r) => (r.ok ? r.body : '')).catch(() => '')))).join('\n');
  const look = siteColors(page.body, css);
  let logo = '';
  for (const { url: at, svg } of siteLogos(page.body, page.url).slice(0, 8)) {
    const file = svg ? { data: svg, ext: 'svg' } : await download(at).catch(() => null);
    if (!file) continue;
    const dir = path.join(configDir, 'brandy', 'studio', 'logos');
    mkdirSync(dir, { recursive: true });
    logo = path.join(dir, `${new URL(page.url).hostname.replace(/^www\./, '')}.${file.ext}`);
    writeFileSync(logo, file.data);
    // The second color of the logo is a better accent than what a button for errors happens to have.
    const inLogo = logoColors(file);
    if (inLogo.length && (!look.color || look.color === BLACK) && !look.accent) look.accent = look.color ? inLogo[0] : '';
    if (inLogo.length && !look.color) look.color = inLogo[0];
    const other = inLogo.find((hex) => apart(hex, look.color) > 35);
    if (other && look.color !== BLACK) look.accent = other;
    break;
  }
  if (!look.color && !logo) throw new Error(`No clear colors or logo found on ${url}. Ask the user for the main color and a logo file.`);
  const missing = [!look.color && 'a main color', !logo && 'a logo'].filter(Boolean);
  return { look: { color: look.color, accent: look.accent, logo }, words: `Read ${new URL(page.url).hostname}.${missing.length ? ` Did not find ${missing.join(' or ')}.` : ''}` };
}
