/** A small web server that only programs on this computer can reach. */
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

export const read = async (stream: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

export function reply(
  res: ServerResponse,
  status: number,
  value: unknown,
  headers: Record<string, string> = {}
): void {
  if (res.headersSent) return void res.end();
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(value));
}

export const refuse = (res: ServerResponse, status: number, message: string) =>
  reply(res, status, { error: { message, type: 'invalid_request_error', code: status } });

/** What the browser shows when a sign-in came back to this app. */
export function page(res: ServerResponse, title: string, text: string): void {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
  res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark">
<style>body{font:17px/1.5 Figtree,system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;margin:0 24px;text-align:center}h1{font-size:28px;font-weight:600;margin:0 0 8px}p{margin:0}</style>
<h1>${title}</h1><p>${text}</p>`);
}

export async function serve(
  answer: (req: IncomingMessage, res: ServerResponse) => Promise<void>
): Promise<{ server: http.Server; port: number }> {
  const server = http.createServer((req, res) => {
    const { port } = server.address() as AddressInfo;
    // A website can give this computer a name of its own to get at what answers here.
    if (req.headers.host !== `127.0.0.1:${port}`) return refuse(res, 403, 'Not allowed');
    answer(req, res).catch((error) => refuse(res, 500, String(error)));
  });
  await new Promise<void>((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve)
  );
  return { server, port: (server.address() as AddressInfo).port };
}

export type Fetch = (url: string, init?: globalThis.RequestInit) => Promise<Response>;

/** Belong to one connection, or are only right for the text as it was packed. */
const ONE_LINE = new Set([
  'accept-encoding',
  'connection',
  'content-encoding',
  'content-length',
  'expect',
  'host',
  'keep-alive',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

export function headersOf({ headers }: IncomingMessage): Record<string, string> {
  const passed = Object.entries(headers).filter(([name]) => !ONE_LINE.has(name));
  // Without a name of its own a request gets the name of this app.
  return { 'user-agent': 'goose', ...Object.fromEntries(passed.map(([k, v]) => [k, String(v)])) };
}

/** Ends when the program that asked is gone. */
export function whileListening(res: ServerResponse): globalThis.AbortSignal {
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  return gone.signal;
}

/** Hands an answer on, piece by piece as it comes in. */
export async function passOn(from: Response, res: ServerResponse): Promise<void> {
  const headers = [...from.headers].filter(([name]) => !ONE_LINE.has(name));
  res.writeHead(from.status, Object.fromEntries(headers));
  res.flushHeaders();
  // When this breaks, the caller has to break off too: a normal end would make half an answer
  // look like a whole one.
  if (from.body) await pipeline(Readable.fromWeb(from.body as ReadableStream), res);
  else res.end();
}
