// The program that Chrome starts for the Brandy extension (Chrome calls this native messaging).
// It passes messages on between the extension and the agents' tools, and knows nothing about them.
// Only our extension can start it, and only programs that can read the user's own files get in.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EXTENSION_IDS, linksDir, writeJson } from './place.js';

const TO_CHROME = 700_000; // Chrome refuses more than 1 MB at once.
const TO_HOST = 128 * 1024 * 1024;
const KNOCK_MS = 3000;

/** Messages of Chrome: four bytes with the length, then JSON. */
export function reader(onMessage) {
  let held = Buffer.alloc(0);
  return (chunk) => {
    held = held.length ? Buffer.concat([held, chunk]) : chunk;
    while (held.length >= 4) {
      const size = held.readUInt32LE(0);
      if (size > TO_HOST) throw new Error('This message is too long.');
      if (held.length < 4 + size) return;
      const text = held.toString('utf8', 4, 4 + size);
      held = held.subarray(4 + size);
      onMessage(JSON.parse(text));
    }
  };
}
export function frames(message, of = randomBytes(6).toString('hex')) {
  const pack = (value) => {
    const body = Buffer.from(JSON.stringify(value));
    const head = Buffer.alloc(4);
    head.writeUInt32LE(body.length);
    return Buffer.concat([head, body]);
  };
  const text = JSON.stringify(message);
  if (Buffer.byteLength(text) <= TO_CHROME) return [pack(message)];
  // A character can take four bytes, and quotes are written with one more in front.
  const step = TO_CHROME / 5;
  const count = Math.ceil(text.length / step);
  return Array.from({ length: count }, (_, i) => pack({ of, part: text.slice(i * step, (i + 1) * step), last: i === count - 1 }));
}

/** One JSON message on each line. */
export function lines(onLine, limit = TO_HOST) {
  let held = '';
  return (chunk) => {
    held += chunk;
    if (held.length > limit) throw new Error('This message is too long.');
    const parts = held.split('\n');
    held = parts.pop();
    for (const part of parts) if (part) onLine(part);
  };
}

const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a)), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

export function runHost(configDir, origin, { input = process.stdin, output = process.stdout, exit = () => process.exit(0) } = {}) {
  if (!EXTENSION_IDS.includes(/^chrome-extension:\/\/([a-p]{32})\/?$/.exec(origin)?.[1])) throw new Error('This is not our extension.');

  const token = randomBytes(32).toString('hex');
  const name = `brandy-agents-${randomBytes(12).toString('hex')}`;
  const folder = process.platform === 'win32' ? null : mkdtempSync(path.join(tmpdir(), 'brandy-'));
  const place = folder ? path.join(folder, 'chrome') : `\\\\.\\pipe\\${name}`;
  const record = path.join(linksDir(configDir), `${process.pid}.json`);
  const waiting = new Map();
  const people = new Set();
  let count = 0;
  let about = null;

  const toChrome = (message) => frames(message).forEach((frame) => output.write(frame));

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    rmSync(record, { force: true });
    if (folder) rmSync(folder, { recursive: true, force: true });
    for (const socket of people) socket.destroy();
    server.close();
    exit();
  };

  const server = createServer((socket) => {
    let known = false;
    const late = setTimeout(() => socket.destroy(), KNOCK_MS);
    const send = (value) => !socket.destroyed && socket.write(`${JSON.stringify(value)}\n`);
    const hear = (line) => {
      const message = JSON.parse(line);
      if (!known) {
        if (!same(message.token, token)) return socket.destroy();
        known = true;
        clearTimeout(late);
        people.add(socket);
        return send({ welcome: about });
      }
      if (message.action === 'quit') return close();
      const id = ++count;
      waiting.set(id, { send, id: message.id, socket });
      toChrome({ id, action: message.action, args: message.args });
    };
    const guest = lines(hear, 2000);
    const friend = lines(hear);
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      try {
        (known ? friend : guest)(chunk);
      } catch {
        socket.destroy();
      }
    });
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      clearTimeout(late);
      people.delete(socket);
      for (const [id, item] of waiting) if (item.socket === socket) waiting.delete(id);
    });
  });

  const read = reader((message) => {
    if (message.hello) {
      about = { ...message.hello, pid: process.pid };
      writeJson(record, { ...about, place, token, at: new Date().toISOString() });
      return toChrome({ welcome: true });
    }
    const item = waiting.get(message.id);
    if (!item) return;
    waiting.delete(message.id);
    item.send({ ...message, id: item.id });
  });

  server.on('error', close);
  server.listen(place, () => {
    input.on('data', (chunk) => {
      try {
        read(chunk);
      } catch {
        close();
      }
    });
    input.on('end', close);
    input.on('error', close);
    output.on('error', close);
  });
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, close);
  return { close, place };
}
