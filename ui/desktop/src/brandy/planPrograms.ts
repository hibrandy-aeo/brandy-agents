/**
 * Plans that work through a program of their maker, which is not Claude Code: gets that program
 * from its maker the first time, checks that it is the right one, and opens its own sign-in. It
 * has a home of its own here, and the app never reads the sign-in in it.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import type { PlanKind, PlanProblem, PlanState, PlanStates } from './api';

interface Download {
  url: string;
  hash: 'sha256' | 'sha512';
  digest: string;
}

interface Program {
  version: string;
  downloads: Partial<Record<string, Download>>;
  /** Takes the program out of what was downloaded. Without it, the download is the program. */
  unpack?: (bytes: Buffer) => Buffer;
  env: (home: string) => Record<string, string>;
  /** Ends well when the user has signed in. */
  signIn: { args: (home: string) => string[]; method?: string };
  signOut: (home: string) => string[];
  /** Written by the program itself when somebody signed in. */
  proof?: string;
}

const GROK_VERSION = '1.0.122';
const grok = (system: string, digest: string): Download => ({
  url: `https://registry.npmjs.org/@xai-official/grok-${system}/-/grok-${system}-${GROK_VERSION}.tgz`,
  hash: 'sha512',
  digest,
});

const ENDING = process.platform === 'win32' ? '.exe' : '';

const GEMINI_PLACE =
  'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208';

function fileInTar(tar: Buffer, wanted: string): Buffer {
  for (let at = 0; tar[at];) {
    const name = tar.toString('latin1', at, at + 100).split('\0', 1)[0];
    const size = parseInt(tar.toString('latin1', at + 124, at + 136), 8);
    if (path.posix.basename(name) === wanted) return tar.subarray(at + 512, at + 512 + size);
    at += 512 * (1 + Math.ceil(size / 512));
  }
  throw new Error(`${wanted} is missing`);
}

const PROGRAMS: Record<PlanKind, Program> = {
  gemini: {
    version: '1.6.2',
    downloads: {
      'win32-x64': {
        url: `${GEMINI_PLACE}/windows-x64/cli_windows_x64.exe`,
        hash: 'sha256',
        digest: '3f01a04dff7563f0d88090016de55a3efcbc30fce91b129b0e74565474eb1054',
      },
      'linux-x64': {
        url: `${GEMINI_PLACE}/linux-x64/cli_linux_x64.tar.gz`,
        hash: 'sha256',
        digest: '5d27b2b25f8a142815bf412d9a0bbde5e0cba4839f04616e6032f142b190736a',
      },
    },
    unpack:
      process.platform === 'win32'
        ? undefined
        : (bytes) => fileInTar(gunzipSync(bytes), 'antigravity'),
    env: () => ({}),
    signIn: {
      args: (home) => ['acp', '--process-per-session', '--disable-telemetry', '--gemini-dir', home],
      method: 'oauth-personal',
    },
    signOut: () => ['logout'],
  },
  grok: {
    version: GROK_VERSION,
    downloads: {
      'win32-x64': grok(
        'win32-x64',
        'uET5Rngy3FSumiyjADJYYB7FSuhiXvVj3g0ZrVyy94HM00DClzVpRBUOHu4WQKJamUeLic6GvQx8NE+MSBQF0w=='
      ),
      'linux-x64': grok(
        'linux-x64',
        'KJWAnzd9ppt/fN8oo2SYCdpAZuu94gPDQ2TWHL2k5n3UTK05cpIKKdMZJOL+dsR+AkHh8z4NMRPd1GzhL9t6+g=='
      ),
    },
    unpack: (bytes) => brotliDecompressSync(fileInTar(gunzipSync(bytes), `grok${ENDING}.br`)),
    env: (home) => ({ GROK_HOME: home, GROK_TELEMETRY_ENABLED: '0' }),
    signIn: { args: () => ['--no-auto-update', 'login'] },
    signOut: () => ['--no-auto-update', 'logout'],
    proof: 'auth.json',
  },
};

const SIGN_IN_MS = 10 * 60_000;
const QUICK_MS = 30_000;
/** With a key in the environment, the program would use that and not the plan. */
const KEYS = /^(XAI|GEMINI|GOOGLE|GOOGLE_GENAI)_API_KEY$/;

class Failed extends Error {
  constructor(readonly problem: PlanProblem) {
    super(problem);
  }
}

class PlanProgram {
  private doing: PlanState['doing'] = null;
  private done = 0;
  private page = '';
  private problem: PlanProblem | null = null;
  private child: ChildProcess | null = null;
  private stopping = new AbortController();
  private readonly program: Program;
  private readonly home: string;
  private readonly saved: string;

  constructor(
    kind: PlanKind,
    private readonly dir: string,
    private readonly env: () => Promise<Record<string, string | undefined>>,
    private readonly get: typeof fetch,
    private readonly onChange: () => void,
    program?: Program
  ) {
    this.program = program ?? PROGRAMS[kind];
    this.home = path.join(dir, kind);
    this.saved = path.join(dir, `${kind}.json`);
    this.kind = kind;
  }
  private readonly kind: PlanKind;

  /** Where the program is or would be. */
  private get file(): string {
    return path.join(this.dir, 'programs', `${this.kind}-${this.program.version}${ENDING}`);
  }

  private get isIn(): boolean {
    const { proof } = this.program;
    return fs.existsSync(this.saved) && (!proof || fs.existsSync(path.join(this.home, proof)));
  }

  state(): PlanState {
    return {
      step: this.isIn ? 'in' : fs.existsSync(this.file) ? 'out' : 'absent',
      doing: this.doing,
      done: this.done,
      page: this.page,
      problem: this.problem,
    };
  }

  /** Does whatever is still missing: gets the program, signs in. */
  async connect(): Promise<PlanState> {
    this.cancel();
    const { signal } = (this.stopping = new AbortController());
    this.set({ doing: 'getting', done: 0, page: '', problem: null });
    try {
      if (!fs.existsSync(this.file)) await this.download(signal);
      signal.throwIfAborted();
      this.set({ doing: 'signing-in' });
      await this.signIn();
      signal.throwIfAborted();
      fs.writeFileSync(this.saved, JSON.stringify({ file: this.file }));
      this.set({ doing: null, page: '' });
    } catch (error) {
      if (signal.aborted) return this.state();
      this.set({
        doing: null,
        page: '',
        problem: error instanceof Failed ? error.problem : 'not-downloaded',
      });
    }
    return this.state();
  }

  cancel(): void {
    this.stopping.abort();
    this.child?.kill();
    this.child = null;
    if (this.doing) this.set({ doing: null, page: '', problem: null });
  }

  /** The program and its home stay, so that connecting again is quick. */
  async signOut(): Promise<void> {
    fs.rmSync(this.saved, { force: true });
    if (fs.existsSync(this.file))
      await this.run(this.program.signOut(this.home), QUICK_MS).catch(() => {});
    this.onChange();
  }

  private async download(signal: AbortSignal): Promise<void> {
    const source = this.program.downloads[`${process.platform}-${process.arch}`];
    if (!source) throw new Failed('not-here');
    const answer = await this.get(source.url, { signal });
    if (!answer.ok || !answer.body) throw new Failed('not-downloaded');
    const size = Number(answer.headers.get('content-length')) || 0;
    const programs = path.dirname(this.file);
    fs.mkdirSync(programs, { recursive: true });
    const draft = `${this.file}.part`;
    const hash = createHash(source.hash);
    const out = await fs.promises.open(draft, 'w');
    let taken = 0;
    try {
      for await (const chunk of answer.body as unknown as AsyncIterable<Uint8Array>) {
        hash.update(chunk);
        await out.write(chunk);
        taken += chunk.length;
        const done = size ? Math.floor((taken / size) * 100) : 0;
        if (done !== this.done) this.set({ done });
      }
    } finally {
      await out.close();
    }
    if (hash.digest(source.hash === 'sha512' ? 'base64' : 'hex') !== source.digest) {
      fs.rmSync(draft, { force: true });
      throw new Failed('wrong-program');
    }
    if (this.program.unpack) fs.writeFileSync(draft, this.program.unpack(fs.readFileSync(draft)));
    fs.chmodSync(draft, 0o755);
    fs.renameSync(draft, this.file);
    for (const name of fs.readdirSync(programs))
      if (name.startsWith(`${this.kind}-`) && !this.file.endsWith(name))
        fs.rmSync(path.join(programs, name), { force: true });
  }

  private async signIn(): Promise<void> {
    fs.mkdirSync(this.home, { recursive: true });
    const { args, method } = this.program.signIn;
    const code = await this.run(args(this.home), SIGN_IN_MS, method);
    if (code === null) throw new Failed('too-late');
    if (code !== 0) throw new Failed('not-signed-in');
  }

  /** With a `method`, the sign-in is asked for in the protocol that the engine speaks too. */
  private async run(args: string[], timeout: number, method?: string): Promise<number | null> {
    const env = Object.fromEntries(
      Object.entries(await this.env()).filter(([name]) => !KEYS.test(name))
    );
    return new Promise((resolve) => {
      const child = spawn(this.file, args, {
        env: { ...env, ...this.program.env(this.home) },
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.child = child;
      const late = setTimeout(() => finish(null), timeout);
      const finish = (code: number | null) => {
        clearTimeout(late);
        resolve(code);
        child.kill();
      };
      const say = (id: number, method: string, params: object) =>
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      let text = '';
      let rest = '';
      const look = (chunk: Buffer) => {
        text += chunk;
        const page = /https:\/\/\S+/.exec(text)?.[0];
        if (!method && page && page !== this.page) this.set({ page });
      };
      child.stderr.on('data', look);
      child.stdout.on('data', (chunk: Buffer) => {
        if (!method) return look(chunk);
        const lines = (rest + chunk).split('\n');
        rest = lines.pop()!;
        for (const line of lines.filter(Boolean)) {
          const { id, error } = JSON.parse(line) as { id?: number; error?: object };
          if (id === 1) say(2, 'authenticate', { methodId: method });
          if (id === 2) finish(error ? 1 : 0);
        }
      });
      child.stdin.on('error', () => {});
      child.on('error', () => finish(1));
      child.on('close', (code) => finish(code ?? 1));
      if (method)
        say(1, 'initialize', {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: { name: 'goose', version: '1.64.0' },
        });
      else child.stdin.end();
    });
  }

  private set(change: Partial<Pick<PlanState, 'doing' | 'done' | 'page' | 'problem'>>): void {
    Object.assign(this, change);
    this.onChange();
  }
}

export class PlanPrograms {
  private readonly all: Record<PlanKind, PlanProgram>;

  constructor(
    configDir: string,
    env: () => Promise<Record<string, string | undefined>>,
    get: typeof fetch,
    onChange: (states: PlanStates) => void,
    programs?: Record<PlanKind, Program>
  ) {
    const dir = path.join(configDir, 'brandy', 'plans');
    const make = (kind: PlanKind) =>
      new PlanProgram(kind, dir, env, get, () => onChange(this.states()), programs?.[kind]);
    this.all = { gemini: make('gemini'), grok: make('grok') };
  }

  states(): PlanStates {
    return { gemini: this.all.gemini.state(), grok: this.all.grok.state() };
  }

  of(kind: PlanKind): PlanProgram {
    return this.all[kind];
  }
}
