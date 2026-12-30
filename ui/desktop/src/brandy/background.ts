import { app, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { BackgroundSettings, WhenClosed } from './api';
import { fromStore } from './microsoftStore';
import { FOR_TERMINAL } from './outside/shared';

/** The app was started by the "brandy" command or by VS Code. */
export const startedForTerminal = process.argv.includes(FOR_TERMINAL);

/** Also in `brandy/windows/store/package/AppxManifest.xml`. */
const START_HIDDEN = '--in-background';

/** People switch the copy from the Microsoft Store on or off in the settings of Windows. */
export function setOpenAtLogin(openAtLogin: boolean): void {
  if (process.platform === 'linux' || fromStore) return;
  app.setLoginItemSettings({ openAtLogin, args: [START_HIDDEN] });
}

interface Saved extends Partial<BackgroundSettings> {
  /** Until 0.6 there was only a switch, and closing the window quit without a question. */
  keepRunning?: boolean;
}

const whenClosedIn = ({ whenClosed, keepRunning }: Saved): WhenClosed =>
  whenClosed ?? (keepRunning ? 'keep' : 'ask');

/** What happens when the last window is closed: go on in the background, quit, or ask first. */
export class Background {
  private readonly file: string;
  private readonly canAsk = new Set<number>();
  private quitting = false;
  private first = true;

  constructor(configDir: string) {
    this.file = path.join(configDir, 'brandy', 'background.json');
    app.on('before-quit', () => {
      this.quitting = true;
    });
  }

  get(): BackgroundSettings {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Saved;
      return { whenClosed: whenClosedIn(saved), openAtLogin: saved.openAtLogin === true };
    } catch {
      return { whenClosed: 'ask', openAtLogin: false };
    }
  }

  set({ whenClosed, openAtLogin }: BackgroundSettings): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ whenClosed, openAtLogin }, null, 2));
    setOpenAtLogin(openAtLogin);
  }

  /** Only for the first window after the computer started, and only with a way to open it. */
  startsHidden(hasTray: boolean): boolean {
    const first = this.first;
    this.first = false;
    if (!first || !hasTray) return false;
    if (startedForTerminal) return true;
    return process.argv.includes(START_HIDDEN) && this.get().whenClosed === 'keep';
  }

  /** The page of this window is there to show the question. */
  listens({ webContents }: BrowserWindow): void {
    const { id } = webContents;
    if (this.canAsk.has(id)) return;
    this.canAsk.add(id);
    const gone = () => this.canAsk.delete(id);
    webContents.once('destroyed', gone);
    webContents.once('render-process-gone', gone);
  }

  /** Handles the closing of the last window. `withTray` makes sure there is a way back to it. */
  hold(window: BrowserWindow, isLast: () => boolean, withTray: () => boolean): void {
    const { id } = window.webContents;
    window.on('session-end', () => {
      this.quitting = true;
    });
    window.on('close', (event) => {
      if (this.quitting || !isLast()) return;
      const { whenClosed } = this.get();
      if (whenClosed === 'keep' && withTray()) {
        event.preventDefault();
        window.hide();
      } else if (whenClosed === 'ask' && this.canAsk.has(id)) {
        event.preventDefault();
        window.webContents.send('brandy-closing');
      }
    });
  }
}
