// Pictures an agent found or had made on the web, kept on this computer so that they can be drawn.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const MAX = 25_000_000;
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg' };
const folder = () => path.join(process.env.BRANDY_CONFIG_DIR ?? '', 'brandy', 'studio', 'pictures');
const nameOf = (address) => createHash('sha256').update(address).digest('hex').slice(0, 32);

/** The local copy of a picture on the web, or nothing. */
export function onDisk(address) {
  if (!/^https?:/i.test(address ?? '') || !existsSync(folder())) return '';
  const name = readdirSync(folder()).find((file) => file.startsWith(`${nameOf(address)}.`));
  return name ? path.join(folder(), name) : '';
}

onDisk.fetch = async (address) => {
  if (onDisk(address)) return;
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(30_000), headers: { accept: 'image/*' } });
    const type = TYPES[(response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()];
    if (!response.ok || !type || Number(response.headers.get('content-length')) > MAX) return;
    const data = Buffer.from(await response.arrayBuffer());
    if (!data.length || data.length > MAX) return;
    mkdirSync(folder(), { recursive: true });
    writeFileSync(path.join(folder(), `${nameOf(address)}.${type}`), data);
  } catch {
    // The caller says which pictures are missing.
  }
};
