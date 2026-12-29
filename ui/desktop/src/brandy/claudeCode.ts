/**
 * Finds the Claude Code on this computer, gets it from Anthropic when it isn't there, and
 * opens its own sign-in. The app never sees the account's password or tokens.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ClaudeProblem, ClaudeState } from './api';

/** The first version that takes its settings the way the agents' engine hands them over. */
const OLDEST = [2, 1, 327];
/** The first version that knows today's models. Under an older one "opus" means a model of the past. */
const RECENT = [2, 1, 354];
const QUICK = 30_000;
const UNHURRIED = 2 * 60_000;
const PATIENCE = 10 * 60_000;
/** Not PATIENCE itself, because only a program that the user waits for can be cancelled. */
const UPDATE = PATIENCE + 1;

interface Command {
  file: string;
  args: string[];
}

const INSTALL: Command =
  process.platform === 'win32'
    ? {
        file: 'powershell.exe',
        args: [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          'irm https://claude.ai/install.ps1 | iex',
        ],
      }
    : {
        file: '/bin/bash',
        args: ['-c', 'set -o pipefail; curl -fsSL https://claude.ai/install.sh | bash'],
      };

interface Saved {
  file: string;
  email: string;
  plan: string;
}

interface Status {
  loggedIn?: boolean;
  email?: string;
  subscriptionType?: string;
}

class Failed extends Error {
  constructor(readonly problem: ClaudeProblem) {
    super(problem);
  }
}

interface Program {
  file: string;
  version: number[];
}

const newer = (a: number[], b: number[]) =>
  a.reduce((found, part, index) => found || part - (b[index] ?? 0), 0);
const isRecent = (program: Program | null) => !!program && newer(program.version, RECENT) >= 0;

/** Windows programs come with a small command file beside them. Only the program itself can be started. */
export function placesOf(home: string, env: Record<string, string | undefined>): string[] {
  const onPath = (Object.entries(env).find(([key]) => key.toUpperCase() === 'PATH')?.[1] ?? '')
    .split(path.delimiter)
    .filter(Boolean);
  const npm = ['node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'];
  if (process.platform === 'win32') {
    return [
      path.join(home, '.local', 'bin', 'claude.exe'),
      path.join(env.APPDATA ?? home, 'npm', ...npm),
      path.join(env.LOCALAPPDATA ?? home, 'Microsoft', 'WinGet', 'Links', 'claude.exe'),
      ...onPath.flatMap((dir) => [path.join(dir, 'claude.exe'), path.join(dir, ...npm)]),
    ];
  }
  return [
    path.join(home, '.local', 'bin'),
    path.join(home, '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    path.join(home, '.npm-global', 'bin'),
    ...onPath,
  ].map((dir) => path.join(dir, 'claude'));
}

export class ClaudeCode {
  private readonly file: string;
  private saved: Saved | null = null;
  private step: ClaudeState['step'] = 'out';
  private doing: ClaudeState['doing'] = null;
  private page = '';
  private problem: ClaudeProblem | null = null;
  private child: ChildProcess | null = null;
  private attempt = 0;
  private looking: Promise<ClaudeState> | null = null;

  constructor(
    configDir: string,
    private readonly home: string,
    private readonly env: () => Promise<Record<string, string | undefined>>,
    private readonly onChange: (state: ClaudeState) => void,
    /** Downloads the part of Claude that the agents talk to, and does nothing if it is there. */
    private readonly getPart: Command,
    private readonly install = INSTALL
  ) {
    this.file = path.join(configDir, 'brandy', 'claude-code.json');
    try {
      this.saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Saved;
      this.step = 'in';
    } catch {
      this.saved = null;
    }
  }

  /** Where the engine's side reads which program to start. */
  get programFile(): string {
    return path.join(path.dirname(this.file), 'claude-code-program');
  }

  state(): ClaudeState {
    return {
      step: this.step,
      doing: this.doing,
      email: this.saved?.email ?? '',
      plan: this.saved?.plan ?? '',
      page: this.page,
      problem: this.problem,
    };
  }

  /** Checks what is on this computer now, because people also sign in and out in a terminal. */
  look(): Promise<ClaudeState> {
    if (this.doing) return Promise.resolve(this.state());
    this.looking ??= this.check().finally(() => (this.looking = null));
    return this.looking;
  }

  /** Does whatever is still missing: installs it, updates it, signs in. */
  async connect(): Promise<ClaudeState> {
    this.cancel();
    const attempt = ++this.attempt;
    const current = () => attempt === this.attempt;
    this.set({ doing: 'looking', problem: null });
    try {
      let program = await this.find();
      if (!current()) return this.state();
      if (!isRecent(program)) {
        this.set({ doing: 'installing' });
        await this.run(this.install.file, this.install.args, PATIENCE);
        if (!current()) return this.state();
        program = await this.find();
      }
      if (!program) throw new Failed('not-installed');
      const { file } = program;
      const part = this.run(this.getPart.file, this.getPart.args, UNHURRIED);
      let status = await this.statusOf(file);
      if (!current()) return this.state();
      if (!status.loggedIn) {
        this.set({ doing: 'signing-in' });
        const { code } = await this.run(file, ['auth', 'login', '--claudeai'], PATIENCE, (text) => {
          const page = /https:\/\/\S+/.exec(text)?.[0];
          if (page && page !== this.page) this.set({ page });
        });
        if (!current()) return this.state();
        status = await this.statusOf(file);
        if (!status.loggedIn) throw new Failed(code === null ? 'too-late' : 'not-signed-in');
      }
      if ((await part).code !== 0) throw new Failed('no-part');
      if (!current()) return this.state();
      this.keep(file, status);
      this.set({ doing: null, page: '' });
    } catch (error) {
      if (!current()) return this.state();
      const problem = error instanceof Failed ? error.problem : 'not-installed';
      this.set({ doing: null, page: '', problem });
    }
    return this.state();
  }

  /**
   * Claude Code brings its models with it and only updates itself in a terminal. So the app asks it
   * to, or people would work with the models of the day they connected.
   */
  async refresh(): Promise<void> {
    if (this.step !== 'in' || this.doing || (await this.staysAsItIs())) return;
    const program = await this.find();
    if (!program) return;
    await this.run(program.file, ['update'], UPDATE);
    if (!isRecent(await this.find())) await this.run(this.install.file, this.install.args, UPDATE);
    await this.look();
  }

  cancel(): void {
    this.attempt++;
    this.child?.kill();
    this.child = null;
    if (this.doing) this.set({ doing: null, page: '', problem: null });
  }

  private async check(): Promise<ClaudeState> {
    const program = await this.find();
    if (!program) {
      this.forget('absent');
    } else {
      const status = await this.statusOf(program.file);
      if (status.loggedIn) this.keep(program.file, status);
      else this.forget('out');
    }
    if (!this.doing) this.set({});
    return this.state();
  }

  private keep(file: string, { email = '', subscriptionType = '' }: Status): void {
    this.saved = { file, email, plan: subscriptionType };
    this.step = 'in';
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.saved));
    fs.writeFileSync(this.programFile, file);
  }

  private forget(step: 'absent' | 'out'): void {
    this.saved = null;
    this.step = step;
    fs.rmSync(this.file, { force: true });
  }

  /** Whether the user told Claude Code not to update. */
  private async staysAsItIs(): Promise<boolean> {
    let own: Record<string, string> = {};
    try {
      const file = path.join(this.home, '.claude', 'settings.json');
      own = JSON.parse(fs.readFileSync(file, 'utf8')).env ?? {};
    } catch {
      // No settings of their own.
    }
    const env = { ...(await this.env()), ...own };
    return !!(env.DISABLE_AUTOUPDATER || env.DISABLE_UPDATES);
  }

  /** The newest one, or null when there is none that is new enough to work with. */
  private async find(): Promise<Program | null> {
    const places = [...new Set(placesOf(this.home, await this.env()))].filter((file) =>
      fs.existsSync(file)
    );
    const found = await Promise.all(
      places.map(async (file) => {
        const { text } = await this.run(file, ['--version'], QUICK);
        const version = /(\d+)\.(\d+)\.(\d+)/.exec(text)?.slice(1).map(Number);
        return { file, version: version ?? [0] };
      })
    );
    const [best] = found.sort((a, b) => newer(b.version, a.version));
    return best && newer(best.version, OLDEST) >= 0 ? best : null;
  }

  private async statusOf(file: string): Promise<Status> {
    const { text } = await this.run(file, ['auth', 'status', '--json'], QUICK);
    try {
      return JSON.parse(text.slice(text.indexOf('{'))) as Status;
    } catch {
      return {};
    }
  }

  /** The code is null when it took too long and was stopped. */
  private async run(
    file: string,
    args: string[],
    timeout: number,
    onText: (text: string) => void = () => {}
  ): Promise<{ code: number | null; text: string }> {
    const env = (await this.env()) as Record<string, string>;
    return new Promise((resolve) => {
      const child = spawn(file, args, {
        env,
        windowsHide: true,
        timeout,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      if (timeout === PATIENCE) this.child = child;
      let text = '';
      const take = (chunk: Buffer) => {
        text += chunk;
        onText(text);
      };
      child.stdout.on('data', take);
      child.stderr.on('data', take);
      child.stdin.on('error', () => {});
      child.on('error', () => resolve({ code: 1, text }));
      child.on('close', (code) => resolve({ code, text }));
    });
  }

  private set(change: Partial<Pick<ClaudeState, 'doing' | 'page' | 'problem'>>): void {
    Object.assign(this, change);
    this.onChange(this.state());
  }
}
