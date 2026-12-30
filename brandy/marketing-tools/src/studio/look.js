// Whose colors and logo a design gets: the brand of this folder, else Brandy's own look.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { here } from '../here.js';

export const BRANDY = { color: '#7157ff', accent: '#ff6a2b' };
const INK = '#0a0a0a';
const WHITE = '#ffffff';

export const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
/** #abc, abc123 and rgb(1, 2, 3) all come up when people and models name a color. */
export function toHex(value) {
  const text = String(value ?? '').trim().toLowerCase();
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) return `#${short.slice(1).map((c) => c + c).join('')}`;
  const long = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(text);
  if (long) return `#${long[1]}`;
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(text);
  return rgb ? hex(rgb.slice(1, 4).map(Number)) : '';
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, share) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * share));
const light = (h) => {
  const [r, g, b] = rgb(h).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** White reads as the more finished choice on a strong color, so it only has to be good enough. */
export const textOn = (bg) => (contrast(bg, WHITE) >= 3 ? WHITE : INK);
/** The same color, moved towards black or white until it can be read on this background. */
function readable(color, bg, wanted) {
  const goal = light(bg) > 0.35 ? '#000000' : WHITE;
  for (let share = 0; share <= 1; share += 0.08) {
    const next = mix(color, goal, share);
    if (contrast(next, bg) >= wanted) return next;
  }
  return goal;
}
const saturation = (h) => {
  const c = rgb(h);
  const max = Math.max(...c);
  return max ? (max - Math.min(...c)) / max : 0;
};

/** Everything a slide needs to know about its colors, for a colored, a light and a dark background. */
export function tones(color, accent) {
  const dull = saturation(color) < 0.12;
  const strong = dull && light(color) > 0.5 ? INK : color;
  const second = accent || (color === BRANDY.color ? BRANDY.accent : '');
  const make = (bg, hi, rib) => {
    const fg = textOn(bg);
    // A button of the color of the ribbon would melt into it.
    const [pill, onpill] = hi === rib ? [fg, bg] : [hi, textOn(hi)];
    return { bg, fg, hi, onhi: textOn(hi), pill, onpill, rib, mut: mix(fg, bg, bg === strong || bg === second ? 0.12 : 0.3), card: mix(bg, fg, 0.09), bar: bg === strong ? mix(bg, fg, 0.3) : mix(bg, strong, bg === INK ? 0.75 : 0.36) };
  };
  const paper = dull ? '#f4f4f5' : mix(WHITE, strong, 0.06);
  const onColor = second && contrast(second, strong) >= 1.35 ? second : textOn(strong);
  const highlight = contrast(onColor, strong) >= 1.9 ? onColor : textOn(strong);
  return {
    // The second color as a background, for a row of posts that should not all look the same.
    second: second ? make(second, readable(strong, second, 3), mix(second, textOn(second), 0.16)) : make(INK, readable(strong, INK, 4), mix(INK, strong, 0.62)),
    color: { ...make(strong, highlight, onColor === textOn(strong) ? mix(strong, textOn(strong), 0.16) : onColor) },
    paper: make(paper, readable(strong, paper, 3.2), mix(paper, strong, 0.16)),
    ink: make(INK, readable(second || strong, INK, 4), mix(INK, strong, 0.62)),
  };
}

const configDir = () => process.env.BRANDY_CONFIG_DIR || '';
const storeFile = (name) => path.join(configDir(), 'brandy', name);
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
export function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2));
  renameSync(temp, file);
}

const holds = (dir, file) => {
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return !rel.startsWith('..') && !path.isAbsolute(rel);
};
const readBrands = () => {
  const store = configDir() ? readJson(storeFile('brands.json')) : null;
  return store && Array.isArray(store.brands) ? store : { current: '', brands: [] };
};
/** In a file of their own, because the app keeps the brands in memory and writes them back whole. */
const readLooks = () => (configDir() && readJson(storeFile('looks.json'))) || {};
/** The look of someone who has not set up a brand. */
const NOBODY = 'none';
/** The brand whose folder this job runs in. A brand folder can sit inside another one. */
function brandOf(store, dir) {
  return (
    store.brands
      .filter((brand) => brand?.dir && holds(brand.dir, dir))
      .sort((a, b) => b.dir.length - a.dir.length)[0] ?? store.brands.find((brand) => brand.id === store.current)
  );
}

export function readLook(dir = here()) {
  const brand = brandOf(readBrands(), dir);
  const own = readLooks()[brand?.id ?? NOBODY];
  const color = isHex(own?.color) ? own.color.toLowerCase() : BRANDY.color;
  const accent = isHex(own?.accent) ? own.accent.toLowerCase() : own?.color ? '' : BRANDY.accent;
  const website = String(brand?.website ?? '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '');
  return {
    name: brand?.name?.trim() ?? '',
    website,
    color,
    accent,
    logo: own?.logo && existsSync(own.logo) ? own.logo : '',
    headline: own?.headline === 'sans' ? 'sans' : 'serif',
    own: isHex(own?.color),
  };
}

export function saveLook(patch, dir = here()) {
  if (!configDir()) throw new Error('This only works inside the app.');
  const brand = brandOf(readBrands(), dir);
  const looks = readLooks();
  const id = brand?.id ?? NOBODY;
  looks[id] = { ...looks[id], ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value)) };
  writeJson(storeFile('looks.json'), looks);
  return { brand: brand?.name ?? '', look: looks[id] };
}
