// The agents' end of the line to Chrome.
import { spawn } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { lines } from './host.js';
import { chromeDir, linksDir, readJson, writeJson } from './place.js';

const ANSWER_MS = 75_000;
const KNOCK_MS = 3000;
const START_MS = 15_000;

export const NOT_CONNECTED =
  'Chrome is not connected. Ask the user to open Chrome. If that does not help, they can press Connect next to Chrome in Brandy Agents: Tools, then On this computer.';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The browsers that are connected now, the newest first. */
export function links(configDir) {
  let names;
  try {
    names = readdirSync(linksDir(configDir)).filter((name) => name.endsWith('.json'));
  } catch {
    return [];
  }
  return names
    .map((name) => ({ file: path.join(linksDir(configDir), name), ...readJson(path.join(linksDir(configDir), name)) }))
    .filter(({ place, token }) => place && token)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

function knock({ place, token }) {
  return new Promise((resolve, reject) => {
    const socket = connect(place);
    const waiting = new Map();
    let count = 0;
    const late = setTimeout(() => socket.destroy(new Error('No answer.')), KNOCK_MS);
    const line = {
      open: true,
      ask: (action, args, wait = ANSWER_MS) =>
        new Promise((done, fail) => {
          if (!line.open) return fail(new Error(NOT_CONNECTED));
          const id = ++count;
          const timer = setTimeout(() => {
            waiting.delete(id);
            fail(new Error('Chrome did not answer in time. Read the page again to see where it is.'));
          }, wait);
          waiting.set(id, { done, fail, timer });
          socket.write(`${JSON.stringify({ id, action, args })}\n`);
        }),
      close: () => socket.destroy(),
    };
    socket.setEncoding('utf8');
    socket.on('connect', () => socket.write(`${JSON.stringify({ token })}\n`));
    socket.on(
      'data',
      lines((text) => {
        const message = JSON.parse(text);
        if ('welcome' in message) {
          clearTimeout(late);
          socket.unref();
          return resolve(line);
        }
        const item = waiting.get(message.id);
        if (!item) return;
        waiting.delete(message.id);
        clearTimeout(item.timer);
        if (message.error) item.fail(new Error(message.error));
        else item.done(message.result);
      })
    );
    socket.on('error', reject);
    socket.on('close', () => {
      clearTimeout(late);
      line.open = false;
      reject(new Error('Closed.'));
      for (const { fail, timer } of waiting.values()) {
        clearTimeout(timer);
        fail(new Error('The connection to Chrome closed.'));
      }
    });
  });
}

const START = {
  win32: ['cmd', ['/c', 'start', '', 'chrome']],
  darwin: ['open', ['-g', '-a', 'Google Chrome']],
};

export class ChromeLink {
  #configDir;
  #line = null;
  #started = false;

  constructor(configDir) {
    this.#configDir = configDir;
  }

  async #find() {
    if (this.#line?.open) return this.#line;
    for (const link of links(this.#configDir)) {
      try {
        this.#line = await knock(link);
        writeJson(path.join(chromeDir(this.#configDir), 'last.json'), { browser: link.browser });
        return this.#line;
      } catch {
        // Left behind by a browser that crashed.
        rmSync(link.file, { force: true });
      }
    }
    return null;
  }

  /** Chrome was connected before and is closed now, so opening it is enough. */
  async #start() {
    const [program, args] = START[process.platform] ?? [];
    const last = readJson(path.join(chromeDir(this.#configDir), 'last.json'));
    if (this.#started || !program || last?.browser !== 'Google Chrome') return null;
    this.#started = true;
    spawn(program, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
    for (const until = Date.now() + START_MS; Date.now() < until; ) {
      await sleep(400);
      const line = await this.#find();
      if (line) return line;
    }
    return null;
  }

  async ask(action, args) {
    const line = (await this.#find()) ?? (action === 'open' ? await this.#start() : null);
    if (!line) throw new Error(NOT_CONNECTED);
    return line.ask(action, args);
  }

  close() {
    this.#line?.close();
  }
}
