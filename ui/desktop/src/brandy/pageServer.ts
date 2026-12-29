import { type Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileOfPage, PAGE_SCHEME } from './fileAddress';

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
};

/** The places that pages load ready-made parts from. */
const PARTS = [
  'https://cdn.jsdelivr.net',
  'https://cdnjs.cloudflare.com',
  'https://unpkg.com',
  'https://cdn.tailwindcss.com',
].join(' ');

/**
 * An agent wrote the page, so it may run, but it cannot send anything out, and as a page
 * without an origin of its own it cannot reach the app or read other files.
 */
const RULES = [
  'sandbox allow-scripts',
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' ${PAGE_SCHEME}: ${PARTS}`,
  `style-src 'unsafe-inline' ${PAGE_SCHEME}: ${PARTS} https://fonts.googleapis.com`,
  `font-src data: ${PAGE_SCHEME}: ${PARTS} https://fonts.gstatic.com`,
  `img-src data: blob: ${PAGE_SCHEME}: https:`,
  `media-src data: blob: ${PAGE_SCHEME}:`,
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

export async function answerPage(
  request: globalThis.Request,
  /** Throws for a file that the window may not see. */
  allow: (file: string) => string
): Promise<Response> {
  let file: string;
  try {
    file = allow(fileOfPage(request.url));
  } catch {
    return new Response(null, { status: 404 });
  }
  const type = TYPES[path.extname(file).slice(1).toLowerCase()];
  if (!type) return new Response(null, { status: 415 });
  return new Response(await fs.promises.readFile(file), {
    headers: {
      'content-type': type,
      'content-security-policy': RULES,
      'x-content-type-options': 'nosniff',
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    },
  });
}

export function servePages(session: Session, allow: (file: string) => string): void {
  session.protocol.handle(PAGE_SCHEME, (request) => answerPage(request, allow));
}
