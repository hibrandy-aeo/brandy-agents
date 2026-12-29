/**
 * Our own tools, in one program for all chats. As programs of each chat they would take four or five
 * times 45 MB, again and again. Chats get their address in `acp/sharedTools.ts`.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import readline from 'node:readline';

const START_MS = 15_000;
const REST_MS = 1000;
const LONGEST_REST_MS = 30_000;

export class SharedTools {
  private readonly key = randomBytes(24).toString('hex');
  private program: ChildProcess | null = null;
  private port = '';
  private rest = REST_MS;
  private stopped = false;

  constructor(
    private readonly file: string,
    private readonly configDir: string,
    private readonly log: (message: string) => void
  ) {}

  /** Without it, each chat starts its own programs as before. */
  running(): boolean {
    return this.port !== '';
  }

  /** What the engine and Claude Code need to reach it. */
  async start(): Promise<Record<string, string>> {
    this.port = await this.launch();
    return { BRANDY_TOOLS_URL: `http://127.0.0.1:${this.port}`, BRANDY_TOOLS_KEY: this.key };
  }

  stop(): void {
    this.stopped = true;
    this.program?.kill();
  }

  private launch(): Promise<string> {
    const program = spawn(this.file, ['shared'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: {
        ...process.env,
        BRANDY_CONFIG_DIR: this.configDir,
        BRANDY_TOOLS_KEY: this.key,
        BRANDY_TOOLS_PORT: this.port,
      },
    });
    this.program = program;
    readline
      .createInterface({ input: program.stderr })
      .on('line', (line) => this.log(`Tools: ${line}`));
    return new Promise((resolve, reject) => {
      const late = setTimeout(() => program.kill(), START_MS);
      readline.createInterface({ input: program.stdout }).once('line', (port) => {
        clearTimeout(late);
        this.rest = REST_MS;
        resolve(port);
      });
      const ended = (reason: unknown) => {
        clearTimeout(late);
        reject(new Error(`The program for the tools ended: ${reason}`));
        // The chats that are open know this address, so it has to come back there.
        if (this.running() && !this.stopped) this.comeBack();
      };
      program.once('error', ended).once('exit', ended);
    });
  }

  private comeBack(): void {
    setTimeout(() => {
      if (!this.stopped) this.launch().catch((error) => this.log(String(error)));
    }, this.rest);
    this.rest = Math.min(this.rest * 2, LONGEST_REST_MS);
  }
}
