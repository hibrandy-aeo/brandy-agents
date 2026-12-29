import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { beforeEach, expect, it, vi } from 'vitest';

const app = new EventEmitter();
vi.mock('electron', () => ({ app: Object.assign(app, { setLoginItemSettings: vi.fn() }) }));
vi.mock('./microsoftStore', () => ({ fromStore: false }));
const { Background } = await import('./background');

let dir: string;
let background: InstanceType<typeof Background>;
beforeEach(() => {
  app.removeAllListeners();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'background-'));
  background = new Background(dir);
});

const save = (text: object) => {
  fs.mkdirSync(path.join(dir, 'brandy'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'brandy', 'background.json'), JSON.stringify(text));
};

function openWindow({ last = true, tray = true, listens = true } = {}) {
  const webContents = Object.assign(new EventEmitter(), { id: 1, send: vi.fn() });
  const window = Object.assign(new EventEmitter(), { webContents, hide: vi.fn() });
  const real = window as unknown as BrowserWindow;
  background.hold(
    real,
    () => last,
    () => tray
  );
  if (listens) background.listens(real);
  const close = () => {
    const event = { preventDefault: vi.fn() };
    window.emit('close', event);
    return event.preventDefault.mock.calls.length ? 'held' : 'closed';
  };
  return { window, webContents, close };
}

it('asks at first, and also when the old switch was off', () => {
  expect(background.get().whenClosed).toBe('ask');
  save({ keepRunning: false, openAtLogin: true });
  expect(background.get()).toEqual({ whenClosed: 'ask', openAtLogin: true });
  save({ keepRunning: true });
  expect(background.get().whenClosed).toBe('keep');
});

it('asks in the window and leaves it open', () => {
  const { close, webContents, window } = openWindow();
  expect(close()).toBe('held');
  expect(webContents.send).toHaveBeenCalledWith('brandy-closing');
  expect(window.hide).not.toHaveBeenCalled();
});

it('closes when the page cannot show the question', () => {
  expect(openWindow({ listens: false }).close()).toBe('closed');
  const { close, webContents } = openWindow();
  webContents.emit('render-process-gone');
  expect(close()).toBe('closed');
});

it('hides the window when the app should keep running', () => {
  background.set({ whenClosed: 'keep', openAtLogin: false });
  const { close, window } = openWindow();
  expect(close()).toBe('held');
  expect(window.hide).toHaveBeenCalled();
  expect(openWindow({ tray: false }).close()).toBe('closed');
});

it('closes without a question when the user chose so, quits, or has another window', () => {
  expect(openWindow({ last: false }).close()).toBe('closed');
  background.set({ whenClosed: 'quit', openAtLogin: false });
  expect(openWindow().close()).toBe('closed');
  background.set({ whenClosed: 'ask', openAtLogin: false });
  app.emit('before-quit');
  expect(openWindow().close()).toBe('closed');
});
