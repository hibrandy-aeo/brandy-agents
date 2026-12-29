/**
 * What agents remember between jobs: one small file per memory in the app's own folder.
 * Running jobs write there too, through `brandy-tools memory`.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Memory, MemoryState } from './api';
import { readStore, writeStore } from './store';

const MAX_TEXT = 400;
const ID = /^[\w-]{1,40}$/;

export class Memories {
  private readonly dir: string;
  private known = '';

  constructor(private readonly configDir: string) {
    this.dir = path.join(configDir, 'brandy', 'memory');
  }

  private fileOf(id: string): string {
    if (!ID.test(id)) throw new Error('Unknown memory.');
    return path.join(this.dir, `${id}.json`);
  }

  private files(): string[] {
    try {
      return fs.readdirSync(this.dir).filter((name) => name.endsWith('.json'));
    } catch {
      return [];
    }
  }

  state(): MemoryState {
    const items = this.files().flatMap((name) => {
      try {
        const item = JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8')) as Memory;
        return item.text ? [{ ...item, id: name.slice(0, -'.json'.length) }] : [];
      } catch {
        return [];
      }
    });
    const settings = readStore(this.configDir, 'memory') as { on?: boolean } | null;
    return {
      on: settings?.on !== false,
      items: items.sort((a, b) => String(b.at).localeCompare(String(a.at))),
    };
  }

  turn(on: boolean): void {
    writeStore(this.configDir, 'memory', { on });
  }

  save({ id, ...item }: Omit<Memory, 'id'> & { id?: string }) {
    const text = item.text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
    if (!text) throw new Error('Write what to remember first.');
    const same = this.state().items.find((old) => old.text === text && old.brand === item.brand);
    const file = this.fileOf(id ?? same?.id ?? randomBytes(3).toString('hex'));
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ ...item, text }, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  }

  remove(ids: string[]): void {
    for (const id of ids) fs.rmSync(this.fileOf(id), { force: true });
  }

  /** Tells when a job or another window changed something. */
  watch(onChange: (state: MemoryState) => void): void {
    const look = () =>
      this.files()
        .map((name) => {
          const stat = fs.statSync(path.join(this.dir, name), { throwIfNoEntry: false });
          return `${name}:${stat?.mtimeMs}`;
        })
        .join();
    this.known = look();
    setInterval(() => {
      const now = look();
      if (now === this.known) return;
      this.known = now;
      onChange(this.state());
    }, 1500).unref?.();
  }
}
