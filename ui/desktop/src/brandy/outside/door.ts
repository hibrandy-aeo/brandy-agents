/**
 * Where the terminal and VS Code reach the app. It is no network port: only programs of this user
 * can open it, and only with a key that is new at every start and lies in the app's own folder.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { lines, recordFile, SPEAKS } from './shared';

const GREET_MS = 5000;
const LEAVE_MS = 2000;
const LOCKED = 'Brandy Agents is locked. Unlock it in the app first.';

export class Refusal extends Error {
  constructor(
    message: string,
    readonly code = 'no'
  ) {
    super(message);
  }
}

interface Setup {
  configDir: string;
  /** The app itself, which the other side starts when it is closed. */
  exe: string;
  version: string;
  isLocked: () => boolean;
  work: (client: number, action: string, args: Record<string, unknown>) => Promise<unknown>;
  onLeave: (client: number) => void;
}

type Hello = { token?: unknown };
type Call = { id: number; action: string; args?: Record<string, unknown> };

const say = (socket: Socket, message: unknown) =>
  void (socket.writable && socket.write(`${JSON.stringify(message)}\n`));

export class Door {
  private server: Server | null = null;
  private folder = '';
  private readonly clients = new Map<number, Socket>();
  private count = 0;

  constructor(private readonly setup: Setup) {}

  get busy(): boolean {
    return this.clients.size > 0;
  }
  get isOpen(): boolean {
    return this.server !== null;
  }

  async open(): Promise<void> {
    if (this.server) return;
    const token = randomBytes(32).toString('hex');
    const server = createServer((socket) => this.greet(socket, token));
    this.server = server;
    let place = `\\\\.\\pipe\\brandy-agents-${randomBytes(16).toString('hex')}`;
    if (process.platform !== 'win32') {
      this.folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-'));
      place = path.join(this.folder, 'door');
    }
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(place, resolve);
    });
    this.write({ place, token, pid: process.pid });
  }

  private write(more: object): void {
    const { configDir, exe, version } = this.setup;
    const file = recordFile(configDir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ exe, version, ...more }), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  }

  /** The place of the app stays written down, so that the terminal can start it again. */
  shut(): void {
    if (!this.server) return;
    this.server.close();
    this.server = null;
    for (const socket of this.clients.values()) socket.destroy();
    this.write({});
    if (this.folder) fs.rmSync(this.folder, { recursive: true, force: true });
  }

  forget(): void {
    this.shut();
    fs.rmSync(recordFile(this.setup.configDir), { force: true });
  }

  /** Before an update: the terminal program is one of the files that get replaced. */
  async sendAway(): Promise<void> {
    this.tellAll({ event: 'quit' });
    const until = Date.now() + LEAVE_MS;
    while (this.busy && Date.now() < until) await sleep(50);
    this.shut();
  }

  tell(client: number, message: { event: string }): void {
    const socket = this.clients.get(client);
    if (socket && !this.setup.isLocked()) say(socket, message);
  }
  tellAll(message: { event: string }): void {
    for (const socket of this.clients.values()) say(socket, message);
  }

  private greet(socket: Socket, token: string): void {
    const client = ++this.count;
    let known = false;
    const timer = setTimeout(() => socket.destroy(), GREET_MS);
    const read = lines((message: Hello & Call) => {
      if (known) {
        void this.answer(client, socket, message);
        return;
      }
      const given = Buffer.from(String(message.token));
      const right = Buffer.from(token);
      if (given.length !== right.length || !timingSafeEqual(given, right)) {
        socket.destroy();
        return;
      }
      known = true;
      clearTimeout(timer);
      this.clients.set(client, socket);
      say(socket, { welcome: { version: this.setup.version, speaks: SPEAKS } });
    });
    socket.setEncoding('utf8');
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      try {
        read(String(chunk));
      } catch {
        socket.destroy();
      }
    });
    socket.on('close', () => {
      clearTimeout(timer);
      if (this.clients.delete(client)) this.setup.onLeave(client);
    });
  }

  private async answer(client: number, socket: Socket, { id, action, args }: Call): Promise<void> {
    try {
      if (this.setup.isLocked()) throw new Refusal(LOCKED, 'locked');
      say(socket, { id, result: (await this.setup.work(client, action, args ?? {})) ?? null });
    } catch (error) {
      const { message, code } = error as Refusal;
      say(socket, { id, error: message || 'That did not work.', code });
    }
  }
}
