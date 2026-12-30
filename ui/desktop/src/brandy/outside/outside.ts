/** Brandy Agents outside of its own window: in a terminal and in VS Code. */
import type { AppPart, AppPartsState, OutsideWork } from '../api';
import { Door, Refusal } from './door';
import { EditorPart, type Part } from './parts';
import { FOR_TERMINAL } from './shared';

/** How long the app stays when it was only started for the terminal, and nobody needs it. */
const REST_MS = 10 * 60_000;
const LOOK_MS = 30_000;
const WINDOW_MS = 60_000;

interface Setup {
  configDir: string;
  exe: string;
  version: string;
  isLocked: () => boolean;
  parts: Record<AppPart, Part>;
  onChange: (state: AppPartsState) => void;
  /** Opens a chat in the window of the app. */
  show: (chat: string) => void;
  log: (line: string) => void;
}

/** The window that does the work, because the chats live there. */
export interface Worker {
  id: number;
  send: (channel: string, value: unknown) => void;
}

export class Outside {
  private readonly door: Door;
  private worker: Worker | null = null;
  private readonly waitForWorker = new Set<(worker: Worker) => void>();
  private readonly open = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private count = 0;
  private working: Promise<unknown> = Promise.resolve();

  constructor(private readonly setup: Setup) {
    this.door = new Door({
      ...setup,
      work: (client, action, args) => this.work(client, action, args),
      onLeave: (client) => this.worker?.send('brandy-outside-left', client),
    });
  }

  /** At the start: opens the door if a part is there, and renews parts of an older version. */
  async begin(): Promise<void> {
    const { parts, log } = this.setup;
    try {
      const { terminal, vscode } = await this.state();
      await this.follow({ terminal, vscode });
      if (terminal.step === 'old') await parts.terminal.install();
      if (vscode.step === 'old' && parts.vscode instanceof EditorPart) {
        await parts.vscode.install(true);
      }
      if (terminal.step === 'old' || vscode.step === 'old') this.setup.onChange(await this.state());
    } catch (error) {
      log(`The terminal and VS Code parts are not ready: ${error}`);
    }
  }

  async state(): Promise<AppPartsState> {
    const { terminal, vscode } = this.setup.parts;
    const [one, other] = await Promise.all([terminal.state(), vscode.state()]);
    return { terminal: one, vscode: other };
  }

  install = (part: AppPart) => this.change(() => this.setup.parts[part].install());
  remove = (part: AppPart) => this.change(() => this.setup.parts[part].remove());

  /** For uninstalling. What could not be removed must not stop the rest. */
  async removeAll(): Promise<void> {
    for (const part of Object.values(this.setup.parts)) {
      await part.remove().catch((error) => this.setup.log(`Could not remove a part: ${error}`));
    }
    this.door.forget();
  }

  private change(work: () => Promise<void>): Promise<AppPartsState> {
    const next = this.working.then(async () => {
      await work();
      const state = await this.state();
      await this.follow(state);
      this.setup.onChange(state);
      return state;
    });
    this.working = next.catch(() => {});
    return next;
  }

  private async follow({ terminal, vscode }: AppPartsState): Promise<void> {
    if (terminal.step !== 'missing' || vscode.step !== 'missing') await this.door.open();
    else this.door.shut();
  }

  ready(worker: Worker): void {
    this.worker = worker;
    this.waitForWorker.forEach((go) => go(worker));
    this.waitForWorker.clear();
  }
  /** The page was loaded again or closed. Everyone opens their chat once more after that. */
  gone(id: number): void {
    if (this.worker?.id !== id) return;
    this.worker = null;
    for (const { reject } of this.open.values())
      reject(new Refusal('The app started again. Try once more.'));
    this.open.clear();
    this.door.tellAll({ event: 'again' });
  }
  answer(id: number, { result, error }: { result?: unknown; error?: string }): void {
    const one = this.open.get(id);
    this.open.delete(id);
    if (error) one?.reject(new Refusal(error));
    else one?.resolve(result);
  }
  tell(client: number, message: { event: string }): void {
    this.door.tell(client, message);
  }
  lockChanged(locked: boolean): void {
    this.door.tellAll({ event: locked ? 'locked' : 'again' });
  }

  private async work(client: number, action: string, args: Record<string, unknown>) {
    if (action === 'show') return this.setup.show(String(args.chat));
    const worker = this.worker ?? (await this.nextWorker());
    return new Promise((resolve, reject) => {
      const id = ++this.count;
      this.open.set(id, { resolve, reject });
      const work: OutsideWork = { id, client, action, args };
      worker.send('brandy-outside-work', work);
    });
  }

  private nextWorker(): Promise<Worker> {
    return new Promise((resolve, reject) => {
      const go = (worker: Worker) => {
        clearTimeout(timer);
        resolve(worker);
      };
      const timer = setTimeout(() => {
        this.waitForWorker.delete(go);
        reject(new Refusal('Brandy Agents has no open window. Open the app first.'));
      }, WINDOW_MS);
      this.waitForWorker.add(go);
    });
  }

  sendAway = () => this.door.sendAway();
  close = () => this.door.shut();

  /** Quits an app that was only started for the terminal, once nobody needs it any more. */
  restWhenAlone(wasSeen: () => boolean, quit: () => void): void {
    if (!process.argv.includes(FOR_TERMINAL)) return;
    let aloneSince = Date.now();
    const timer = setInterval(async () => {
      if (wasSeen()) return clearInterval(timer);
      const works = this.door.busy || (await this.work(0, 'busy', {}).catch(() => true));
      if (works) aloneSince = Date.now();
      else if (Date.now() - aloneSince > REST_MS && !wasSeen()) quit();
    }, LOOK_MS);
    timer.unref();
  }
}
