import { beforeEach, expect, it, vi } from 'vitest';

const { made, heard } = vi.hoisted(() => ({
  made: [] as { title: string; open: boolean; click?: () => void }[],
  heard: new Map<string, () => void>(),
}));

vi.mock('electron', () => ({
  app: { on: (name: string, listener: () => void) => heard.set(name, listener) },
  Notification: class {
    private readonly note: (typeof made)[number];
    constructor({ title }: { title: string }) {
      this.note = { title, open: false };
      made.push(this.note);
    }
    on = (_name: string, listener: () => void) => (this.note.click = listener);
    show = () => (this.note.open = true);
    close = () => (this.note.open = false);
  },
}));

const { clearNoticesOnReturn, notice, withdraw } = await import('./notices');
const open = () => made.filter((note) => note.open).map(({ title }) => title);
const show = (about: string, title: string) =>
  notice(about, { title, body: '', silent: false }, () => {});

beforeEach(() => {
  made.length = 0;
});

it('keeps one notification for each thread, the newest', () => {
  show('thread 1', 'Needs your OK');
  show('thread 2', 'Needs your OK too');
  show('thread 1', 'Finished');
  expect(open()).toEqual(['Needs your OK too', 'Finished']);
  withdraw('thread 2');
  expect(open()).toEqual(['Finished']);
});

it('clears them when the user comes back to the app', () => {
  clearNoticesOnReturn();
  show('thread 1', 'Finished');
  heard.get('browser-window-focus')?.();
  expect(open()).toEqual([]);
});
