import { protocol, type Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { FILE_SCHEME, fileOfAddress, PAGE_SCHEME } from './fileAddress';

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  mov: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
};

/** Must run before the app is ready. */
export function announceFileServer(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: FILE_SCHEME, privileges: { standard: true, secure: true, stream: true } },
    { scheme: PAGE_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

/** `bytes=start-end`, where either side can be missing. */
export function readRange(
  header: string | null,
  size: number
): { start: number; end: number } | null {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function answerFile(
  request: globalThis.Request,
  /** Throws for a file that the window may not see. */
  allow: (file: string) => string
): Promise<Response> {
  let file: string;
  try {
    file = allow(fileOfAddress(request.url));
  } catch {
    return new Response(null, { status: 404 });
  }
  const type = TYPES[path.extname(file).slice(1).toLowerCase()];
  if (!type) return new Response(null, { status: 415 });
  const { size } = await fs.promises.stat(file);
  const range = readRange(request.headers.get('range'), size);
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const body =
    size === 0
      ? null
      : (Readable.toWeb(fs.createReadStream(file, { start, end })) as globalThis.BodyInit);
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      'content-type': type,
      'content-length': String(end - start + 1),
      'accept-ranges': 'bytes',
      ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}),
    },
  });
}

export function serveFiles(session: Session, allow: (file: string) => string): void {
  session.protocol.handle(FILE_SCHEME, (request) => answerFile(request, allow));
}
