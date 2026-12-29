/** Hides the app until Windows Hello says that the user is back. */
import fs from 'node:fs';
import path from 'node:path';
import type { LockSettings, LockState } from './api';
import type { Hello } from './hello';

const LOOK_EVERY_MS = 15_000;
const OFF: LockSettings = { on: false, after: 15 };

export class AppLock {
  private readonly file: string;
  private settings: LockSettings;
  private locked: boolean;
  private lost = false;
  private asking: Promise<LockState> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    configDir: string,
    private readonly hello: Hello,
    /** Seconds since the user last touched the computer. */
    private readonly idleFor: () => number,
    private readonly onChange: (state: LockState) => void
  ) {
    this.file = path.join(configDir, 'brandy', 'lock.json');
    try {
      this.settings = { ...OFF, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) };
    } catch {
      this.settings = OFF;
    }
    this.locked = this.settings.on;
    this.watch();
  }

  state(): LockState {
    return { ...this.settings, locked: this.locked, lost: this.lost };
  }

  isThere(): Promise<boolean> {
    return this.hello.isThere();
  }

  lock(): void {
    if (!this.settings.on || this.locked) return;
    this.locked = true;
    this.tell();
  }

  /** One question at a time, also when two windows ask. */
  unlock(window: bigint): Promise<LockState> {
    if (!this.locked) return Promise.resolve(this.state());
    this.asking ??= this.askUser(window).finally(() => (this.asking = null));
    return this.asking;
  }

  /** Turning it on or off asks as well, so nobody else can do it. */
  async change(settings: LockSettings, window: bigint): Promise<LockState> {
    if (settings.on !== this.settings.on) {
      const message = settings.on ? 'Turn on the app lock' : 'Turn off the app lock';
      if ((await this.hello.ask(window, message)) !== 'yes') return this.state();
    }
    this.lost = false;
    this.save(settings);
    this.tell();
    return this.state();
  }

  /** For a single step, such as copying a password. Without the lock nobody is asked. */
  async confirm(window: bigint, message: string): Promise<boolean> {
    if (!this.settings.on) return true;
    return (await this.hello.ask(window, message)) === 'yes';
  }

  private async askUser(window: bigint): Promise<LockState> {
    const answer = await this.hello.ask(window, 'Open Brandy Agents');
    if (answer === 'no') return this.state();
    this.locked = false;
    if (answer === 'missing') {
      // Without Windows Hello nobody could ever get in again.
      this.lost = true;
      this.save({ ...this.settings, on: false });
    }
    this.tell();
    return this.state();
  }

  private save(settings: LockSettings): void {
    this.settings = { on: settings.on, after: settings.after };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.settings));
    this.watch();
  }

  private watch(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const { on, after } = this.settings;
    if (!on || after === 0) return;
    this.timer = setInterval(() => {
      if (this.idleFor() >= after * 60) this.lock();
    }, LOOK_EVERY_MS);
    this.timer.unref();
  }

  private tell(): void {
    this.onChange(this.state());
  }
}
