/** The colors and logo that files get, as the Brand page reads and changes them. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Look, ShownLook } from '../api';
import { readStore, writeStore } from '../store';

const MAX_LOGO = 5 * 1024 * 1024;
const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};
export const LOGO_ENDINGS = Object.keys(TYPES).map((ending) => ending.slice(1));

const HEX = /^#[0-9a-f]{6}$/i;
const EMPTY: Look = { color: '', accent: '', logo: '', headline: 'serif' };
type Looks = Record<string, Partial<Look>>;

const all = (configDir: string) => (readStore(configDir, 'looks') ?? {}) as Looks;

function pictureOf(file: string): string {
  const type = TYPES[path.extname(file).toLowerCase()];
  const size = type ? fs.statSync(file, { throwIfNoEntry: false })?.size : undefined;
  if (!size || size > MAX_LOGO) return '';
  return `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
}

export function getLook(configDir: string, brandId: string): ShownLook {
  const look = { ...EMPTY, ...all(configDir)[brandId] };
  const picture = look.logo ? pictureOf(look.logo) : '';
  return { ...look, logo: picture ? look.logo : '', picture };
}

export function setLook(configDir: string, brandId: string, patch: Partial<Look>): ShownLook {
  const looks = all(configDir);
  const next = { ...EMPTY, ...looks[brandId], ...patch };
  for (const key of ['color', 'accent'] as const) if (!HEX.test(next[key])) next[key] = '';
  const { color, accent, logo, headline } = next;
  writeStore(configDir, 'looks', { ...looks, [brandId]: { color, accent, logo, headline } });
  return getLook(configDir, brandId);
}

/** Keeps a copy, so the logo is still there after the user tidies up their downloads. */
export function takeLogo(configDir: string, brandId: string, file: string): ShownLook {
  if (!pictureOf(file))
    throw new Error('This picture can’t be used. Take a PNG, JPG or SVG under 5 MB.');
  const folder = path.join(configDir, 'brandy', 'studio', 'logos');
  fs.mkdirSync(folder, { recursive: true });
  const copy = path.join(
    folder,
    `${brandId.replace(/[^\w-]+/g, '-')}${path.extname(file).toLowerCase()}`
  );
  if (path.resolve(copy) !== path.resolve(file)) fs.copyFileSync(file, copy);
  return setLook(configDir, brandId, { logo: copy });
}

/** Reads the colors and the logo of a website. The tools that agents use do the reading. */
export async function lookFromSite(
  configDir: string,
  binDir: string,
  brandId: string,
  address: string
): Promise<ShownLook> {
  const tool = path.join(
    binDir,
    process.platform === 'win32' ? 'brandy-tools.exe' : 'brandy-tools'
  );
  const found = await new Promise<Partial<Look>>((resolve, reject) =>
    execFile(
      tool,
      ['look', address],
      { env: { ...process.env, BRANDY_CONFIG_DIR: configDir }, timeout: 60_000, windowsHide: true },
      (error, stdout) => {
        try {
          if (error) throw error;
          resolve(JSON.parse(stdout) as Partial<Look>);
        } catch {
          reject(new Error('No colors or logo could be read there. Pick them yourself.'));
        }
      }
    )
  );
  // Only what was found, so that a logo the user picked is not lost.
  return setLook(
    configDir,
    brandId,
    Object.fromEntries(Object.entries(found).filter(([, value]) => value))
  );
}
