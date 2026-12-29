/**
 * The terminals of the side panel. Each one is a small program of ours that runs the shell. They are
 * for the user alone: agents have their own way to run commands, and never see these.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type { Terminal, TerminalPart } from './api';
import { pathVariable } from '../utils/pathUtils';

/** What a window gets to see again after it was loaded anew. */
const KEEP = 200_000;
/** Characters on their way to the window. Beyond that the program in the terminal has to wait. */
const MOST_AHEAD = 500_000;
const ENOUGH_AHEAD = 100_000;
/** A shell that ends sooner has not started right, and what it said about it has to stay. */
const STARTED_MS = 3000;
/** Until the window says how much room there is. */
const SIZE = '80x24';

type Env = Record<string, string | undefined>;

interface Running extends Terminal {
  program: ChildProcess;
  text: string;
  /** How many characters came so far. */
  total: number;
  /** How many of them the window has drawn. Null while no window looks. */
  drawn: number | null;
  startedAt: number;
}

const described = ({ id, placeId, folder, title, ended }: Running): Terminal => ({
  id,
  placeId,
  folder,
  title,
  ended,
});

/** The keys and switches of this app are nothing for the programs of the user. */
export const ownEnv = (env: Env): Env =>
  Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !/^(BRANDY|GOOSE|ELECTRON|CHROME|PLAYWRIGHT|ENABLE_PLAYWRIGHT)(_|$)/i.test(name)
    )
  );

const isInPath = (name: string, env: Env): boolean =>
  (env[pathVariable()] ?? env.PATH ?? '')
    .split(path.delimiter)
    .some((dir) => dir && fs.existsSync(path.join(dir, name)));

export function shellFor(env: Env, platform = process.platform): string[] {
  if (platform !== 'win32') {
    return [env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash'), '-l'];
  }
  return [isInPath('pwsh.exe', env) ? 'pwsh.exe' : 'powershell.exe', '-NoLogo'];
}

/** The last part of a text, from the start of a line, so that no color code is cut in two. */
export function lastPart(text: string, most: number): string {
  if (text.length <= most) return text;
  const from = text.indexOf('\n', text.length - most);
  return text.slice(from < 0 ? text.length - most : from + 1);
}

export class Terminals {
  private readonly running = new Map<string, Running>();

  constructor(
    private readonly program: { file: string; args: string[] },
    private readonly env: () => Promise<Env>,
    private readonly onPart: (part: TerminalPart) => void,
    private readonly onChange: (terminals: Terminal[]) => void
  ) {}

  list(): Terminal[] {
    return [...this.running.values()].map(described);
  }

  async open(placeId: string, folder: string): Promise<Terminal> {
    const env = ownEnv(await this.env());
    const { file, args } = this.program;
    const program = spawn(file, [...args, 'terminal', SIZE, ...shellFor(env)], {
      cwd: folder,
      env: env as Record<string, string>,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const terminal: Running = {
      id: randomUUID(),
      placeId,
      folder,
      title: this.freeTitle(placeId),
      ended: false,
      program,
      text: '',
      total: 0,
      drawn: null,
      startedAt: Date.now(),
    };
    this.running.set(terminal.id, terminal);
    program.stdin!.on('error', () => {});
    readline.createInterface({ input: program.stdout! }).on('line', (line) => {
      const { data } = JSON.parse(line) as { data?: string };
      if (data) this.hear(terminal, data);
    });
    program.once('error', () => this.ended(terminal));
    program.once('close', () => this.ended(terminal));
    this.told();
    return described(terminal);
  }

  /** What the window has to draw first. From then on every part goes there too. */
  look(id: string): TerminalPart {
    const terminal = this.get(id);
    terminal.drawn = terminal.total;
    terminal.program.stdout!.resume();
    return { id, data: terminal.text, upTo: terminal.total };
  }

  write(id: string, data: string): void {
    this.send(id, { data });
  }

  resize(id: string, cols: number, rows: number): void {
    this.send(id, { size: [cols, rows] });
  }

  drew(id: string, upTo: number): void {
    const terminal = this.running.get(id);
    if (!terminal) return;
    terminal.drawn = upTo;
    if (terminal.total - upTo < ENOUGH_AHEAD) terminal.program.stdout!.resume();
  }

  close(id: string): void {
    const terminal = this.running.get(id);
    if (!terminal) return;
    this.running.delete(id);
    // It stops the shell and everything that runs in it.
    terminal.program.stdin!.end();
    terminal.program.stdout!.resume();
    this.told();
  }

  stop(): void {
    for (const id of [...this.running.keys()]) this.close(id);
  }

  private get(id: string): Running {
    const terminal = this.running.get(id);
    if (!terminal) throw new Error('This terminal is closed.');
    return terminal;
  }

  private send(id: string, message: object): void {
    const terminal = this.running.get(id);
    if (terminal && !terminal.ended) terminal.program.stdin!.write(`${JSON.stringify(message)}\n`);
  }

  private hear(terminal: Running, data: string): void {
    terminal.text = lastPart(terminal.text + data, KEEP);
    terminal.total += data.length;
    if (terminal.drawn === null || !this.running.has(terminal.id)) return;
    this.onPart({ id: terminal.id, data, upTo: terminal.total });
    if (terminal.total - terminal.drawn > MOST_AHEAD) terminal.program.stdout!.pause();
  }

  private ended(terminal: Running): void {
    if (!this.running.has(terminal.id) || terminal.ended) return;
    terminal.ended = true;
    if (Date.now() - terminal.startedAt > STARTED_MS) this.running.delete(terminal.id);
    this.told();
  }

  private freeTitle(placeId: string): string {
    const taken = new Set(this.list().flatMap((one) => (one.placeId === placeId ? one.title : [])));
    for (let number = 1; ; number++) {
      const title = number === 1 ? 'Terminal' : `Terminal ${number}`;
      if (!taken.has(title)) return title;
    }
  }

  private told(): void {
    this.onChange(this.list());
  }
}
