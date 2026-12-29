// The agents' end of the line to the browsers: the user's Chrome, and the one inside the app.
import { spawn } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { lines } from './host.js';
import { chromeDir, linksDir, readJson, writeJson } from './place.js';

const ANSWER_MS = 75_000;
const KNOCK_MS = 3000;
const START_MS = 15_000;
/** The user may be asked first. */
const SIGN_IN_MS = 17 * 60_000;

export const NOT_CONNECTED =
  'No browser is there to work in. Ask the user to close Brandy Agents and open it again.';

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
            fail(new Error('The browser did not answer in time. Read the page again to see where it is.'));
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
        fail(new Error('The connection to the browser closed.'));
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
  /** The open lines, by the file that led there. */
  #lines = new Map();
  /** Which line a tab is on. */
  #tabs = new Map();
  #started = false;

  constructor(configDir) {
    this.#configDir = configDir;
  }

  async #all() {
    const found = [];
    for (const link of links(this.#configDir)) {
      try {
        if (!this.#lines.get(link.file)?.open) {
          this.#lines.set(link.file, await knock(link));
          if (!link.own) writeJson(path.join(chromeDir(this.#configDir), 'last.json'), { browser: link.browser });
        }
        found.push(Object.assign(this.#lines.get(link.file), { own: !!link.own, paused: !!link.paused }));
      } catch {
        // Left behind by a browser that crashed.
        rmSync(link.file, { force: true });
      }
    }
    return found;
  }

  /** Chrome was connected before and is closed now, so opening it is enough. */
  async #start() {
    const [program, args] = START[process.platform] ?? [];
    const last = readJson(path.join(chromeDir(this.#configDir), 'last.json'));
    const isOn = readJson(path.join(chromeDir(this.#configDir), 'state.json'))?.on;
    if (this.#started || !program || !isOn || last?.browser !== 'Google Chrome') return null;
    this.#started = true;
    spawn(program, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
    for (const until = Date.now() + START_MS; Date.now() < until; ) {
      await sleep(400);
      const line = (await this.#all()).find(({ own }) => !own);
      if (line) return line;
    }
    return null;
  }

  /**
   * A new tab opens in Chrome, where the user is signed in, unless they paused it there. Sites that
   * they sign in to inside the app open there.
   */
  async #forNew(lines, url) {
    const inside = lines.find((line) => line.own);
    if (url && (await inside?.ask('knows', { url }).catch(() => false)) === true) return inside;
    const chrome = lines.find(({ own }) => !own) ?? (await this.#start());
    return chrome?.paused ? (inside ?? chrome) : (chrome ?? inside);
  }

  async #withTab(lines, tab, session) {
    const known = this.#tabs.get(tab);
    if (known?.open) return known;
    if (lines.length < 2) return lines[0];
    for (const line of lines) {
      if ((await line.ask('tabs', { session }).catch(() => [])).some((item) => item.tab === tab)) return line;
    }
    return lines[0];
  }

  async ask(action, args) {
    const lines = await this.#all();
    if (action === 'tabs') {
      const lists = await Promise.all(lines.map(async (line) => (await line.ask(action, args)).map((item) => this.#note(line, item))));
      return lists.flat();
    }
    const line = args.tab === undefined ? await this.#forNew(lines, args.url) : await this.#withTab(lines, args.tab, args.session);
    if (!line) throw new Error(NOT_CONNECTED);
    if (action !== 'sign_in') return this.#note(line, await line.ask(action, args));
    if (!line.own) throw new Error('Saved logins work only in the Browser tab of the side panel. In Chrome the user signs in: ask them to do it in that tab.');
    return this.#note(line, await line.ask(action, args, SIGN_IN_MS));
  }

  #note(line, result) {
    for (const tab of [result?.tab, ...(result?.opened ?? [])]) if (tab !== undefined) this.#tabs.set(tab, line);
    return result?.tab === undefined ? result : { ...result, own: line.own };
  }

  close() {
    for (const line of this.#lines.values()) line.close();
  }
}
