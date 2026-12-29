import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Ask, GuardLogEntry } from './api';

const LOG_LINES = 200;
const ASK_MS = 15 * 60_000;
const LOG_LIMIT = 2 * 1024 * 1024;

/** Actions held by the guard: it leaves a file per question and waits for an answer file. */
export class Asks {
  private readonly dir: string;
  private readonly logFile: string;
  private known = '';
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(configDir: string) {
    this.dir = path.join(configDir, 'brandy', 'asks');
    this.logFile = path.join(configDir, 'brandy', 'guard-log.jsonl');
  }

  list(): Ask[] {
    let names: string[];
    try {
      names = fs.readdirSync(this.dir).filter((name) => name.endsWith('.json'));
    } catch {
      return [];
    }
    return names
      .flatMap((name) => {
        const file = path.join(this.dir, name);
        try {
          const ask = JSON.parse(fs.readFileSync(file, 'utf8')) as Ask;
          if (ask.until < Date.now()) {
            // Its agent was stopped, so nobody waits for the answer any more.
            fs.rmSync(file, { force: true });
            return [];
          }
          return /^[\w-]+$/.test(ask.id) ? [ask] : [];
        } catch {
          return [];
        }
      })
      .sort((a, b) => a.at.localeCompare(b.at));
  }

  answer(id: string, allow: boolean): void {
    const asks = this.list();
    const asked = asks.find((ask) => ask.id === id);
    if (!asked) return;
    // A yes to a site or a login counts for every agent, so agents that ask about the same one get the same answer.
    const answered = asks.filter(
      (ask) =>
        ask === asked ||
        (asked.kind === 'site' && ask.kind === 'site' && ask.input.site === asked.input.site) ||
        (asked.kind === 'login' &&
          ask.kind === 'login' &&
          ask.input.site === asked.input.site &&
          ask.input.login === asked.input.login)
    );
    this.settle(answered, allow);
  }

  /** Asks for the app itself, the same way as the guard does. No answer counts as no. */
  async ask(ask: Omit<Ask, 'id' | 'at' | 'until'>, wait = ASK_MS): Promise<'yes' | 'no' | 'late'> {
    const id = randomUUID();
    const until = Date.now() + wait;
    const file = path.join(this.dir, `${id}.json`);
    const answer = path.join(this.dir, `${id}.answer`);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(
      `${file}.tmp`,
      JSON.stringify({ ...ask, id, at: new Date().toISOString(), until })
    );
    fs.renameSync(`${file}.tmp`, file);
    try {
      while (Date.now() < until) {
        await sleep(250);
        if (fs.existsSync(answer)) {
          const said = fs.readFileSync(answer, 'utf8').trim();
          if (said) return said === 'allow' ? 'yes' : 'no';
        }
      }
      return 'late';
    } finally {
      fs.rmSync(file, { force: true });
      fs.rmSync(answer, { force: true });
    }
  }

  /** The user stopped this chat, so none of its questions needs an answer. */
  drop(sessionId: string): void {
    const left = this.list().filter((ask) => ask.sessionId === sessionId);
    this.settle(left, false);
  }

  private settle(asks: Ask[], allow: boolean): void {
    for (const { id } of asks) {
      fs.writeFileSync(path.join(this.dir, `${id}.answer`), allow ? 'allow' : 'deny');
      fs.rmSync(path.join(this.dir, `${id}.json`), { force: true });
    }
  }

  /** Nothing can still be waiting from before the app started. */
  reset(): void {
    fs.rmSync(this.dir, { recursive: true, force: true });
    if ((fs.statSync(this.logFile, { throwIfNoEntry: false })?.size ?? 0) > LOG_LIMIT) {
      const lines = fs.readFileSync(this.logFile, 'utf8').trim().split('\n').slice(-2000);
      fs.writeFileSync(this.logFile, `${lines.join('\n')}\n`);
    }
  }

  watch(onChange: (asks: Ask[], added: Ask[]) => void): void {
    let before: Ask[] = [];
    this.timer = setInterval(() => {
      const asks = this.list();
      const key = asks.map((ask) => ask.id).join();
      if (key === this.known) return;
      this.known = key;
      const added = asks.filter((ask) => !before.some((old) => old.id === ask.id));
      before = asks;
      onChange(asks, added);
    }, 400);
    this.timer.unref?.();
  }

  log(): GuardLogEntry[] {
    try {
      return fs
        .readFileSync(this.logFile, 'utf8')
        .trim()
        .split('\n')
        .slice(-LOG_LINES)
        .map((line) => JSON.parse(line) as GuardLogEntry)
        .reverse();
    } catch {
      return [];
    }
  }
}
