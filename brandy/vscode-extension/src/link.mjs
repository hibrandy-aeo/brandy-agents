// The way to the Brandy Agents app, for the terminal and for VS Code. The app writes down where it
// listens in a small file that only this user can read. Nothing here keeps a sign-in or a chat.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** Also in ui/desktop/src/brandy/background.ts. */
export const FOR_TERMINAL = '--for-terminal';
/** Raised when an older app or an older extension can no longer understand the other. */
export const SPEAKS = 1;
const START_MS = 90_000;

export class LinkError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function configDirOf(env = process.env, platform = process.platform, home = homedir()) {
  if (env.BRANDY_CONFIG_DIR) return env.BRANDY_CONFIG_DIR;
  const data =
    { win32: env.APPDATA || path.join(home, 'AppData', 'Roaming'), darwin: path.join(home, 'Library', 'Application Support') }[platform] ??
    (env.XDG_CONFIG_HOME || path.join(home, '.config'));
  return path.join(data, 'Brandy Agents', 'agent', 'config');
}

export const recordFile = (configDir) => path.join(configDir, 'brandy', 'outside.json');
export function readRecord(configDir) {
  try {
    return JSON.parse(readFileSync(recordFile(configDir), 'utf8'));
  } catch {
    return null;
  }
}

/** The app must start as itself, also from inside VS Code, which is made with the same parts. */
export const cleanEnv = (env) =>
  Object.fromEntries(Object.entries(env).filter(([key]) => !/^(ELECTRON_|VSCODE_|NODE_OPTIONS$|CHROME_DESKTOP$)/i.test(key)));

function startApp(exe, env) {
  const args = [FOR_TERMINAL, ...(env.BRANDY_APP_ARGS ? env.BRANDY_APP_ARGS.split(' ') : [])];
  const child = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env: cleanEnv(env) });
  child.on('error', () => {});
  child.unref();
}

/** Splits what comes in into lines of JSON. */
export function lines(onMessage) {
  let held = '';
  return (chunk) => {
    held += chunk;
    const parts = held.split('\n');
    held = parts.pop();
    for (const part of parts) if (part) onMessage(JSON.parse(part));
  };
}

function knock({ place, token }, who) {
  return new Promise((resolve, reject) => {
    const socket = connect(place);
    socket.setEncoding('utf8');
    const fail = (error) => {
      socket.destroy();
      reject(error ?? new Error('closed'));
    };
    const timer = setTimeout(fail, 5000);
    socket.once('error', fail);
    socket.once('close', () => fail());
    socket.once('connect', () => socket.write(`${JSON.stringify({ token, who, speaks: SPEAKS })}\n`));
    let link = null;
    const read = lines((message) => {
      if (link) return link.hear(message);
      if (!message.welcome) return fail();
      clearTimeout(timer);
      socket.removeAllListeners('error');
      socket.removeAllListeners('close');
      link = new Link(socket, message.welcome);
      resolve(link);
    });
    socket.on('data', (chunk) => {
      try {
        read(chunk);
      } catch {
        socket.destroy();
      }
    });
  });
}

/** One open line. `onEvent` hears what happens in the chats that were opened here. */
export class Link {
  waiting = new Map();
  count = 0;
  closed = false;
  onEvent = () => {};
  onClose = () => {};

  constructor(socket, about) {
    this.socket = socket;
    this.about = about;
    socket.on('error', () => {});
    socket.on('close', () => {
      this.closed = true;
      for (const { reject } of this.waiting.values()) reject(new LinkError('gone', 'Brandy Agents was closed.'));
      this.waiting.clear();
      this.onClose();
    });
  }
  hear(message) {
    if (message.event) return this.onEvent(message);
    const one = this.waiting.get(message.id);
    this.waiting.delete(message.id);
    if (message.error) one?.reject(new LinkError(message.code ?? 'no', message.error));
    else one?.resolve(message.result);
  }
  ask(action, args = {}) {
    if (this.closed) return Promise.reject(new LinkError('gone', 'Brandy Agents was closed.'));
    return new Promise((resolve, reject) => {
      const id = ++this.count;
      this.waiting.set(id, { resolve, reject });
      this.socket.write(`${JSON.stringify({ id, action, args })}\n`);
    });
  }
  close() {
    this.socket.destroy();
  }
}

/**
 * Opens a line to the app and starts it in the background when it is closed.
 * With `mayStart: false` it only looks. `exe` is where the app is when it never wrote that down.
 */
export async function openLink({ who, exe, env = process.env, configDir = configDirOf(env), mayStart = true, onStarting = () => {}, startMs = START_MS }) {
  const until = Date.now() + startMs;
  let started = false;
  for (;;) {
    const record = readRecord(configDir);
    if (record?.place) {
      const link = await knock(record, who).catch(() => null);
      if (link) {
        if (link.about.speaks === SPEAKS) return link;
        link.close();
        throw new LinkError('old', 'Brandy Agents and this part have different versions. Open Brandy Agents, then "Apps and extensions", and install it again.');
      }
    }
    if (!started) {
      if (!mayStart) throw new LinkError('closed', 'Brandy Agents is closed.');
      const program = [record?.exe, exe].find((file) => file && existsSync(file));
      if (!program) throw new LinkError('missing', 'Brandy Agents is not on this computer. Get it at hibrandy.com/agents');
      started = true;
      onStarting();
      startApp(program, env);
    }
    if (Date.now() > until) {
      throw new LinkError('late', 'Brandy Agents did not answer. Open the app, look under "Apps and extensions" if this part is on, and try again.');
    }
    await sleep(300);
  }
}
