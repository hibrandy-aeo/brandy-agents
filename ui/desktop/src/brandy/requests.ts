import fs from 'node:fs';
import path from 'node:path';
import type { TeamReply, TeamRequest } from './api';

const LOOK_EVERY_MS = 150;

/** What an agent asks of the app: it leaves a file per request and waits for an answer file. */
export class Requests {
  private readonly dir: string;
  private readonly seen = new Set<string>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(configDir: string) {
    this.dir = path.join(configDir, 'brandy', 'requests');
  }

  /** Nobody can still be waiting from before the app started. */
  reset(): void {
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  answer(id: string, reply: TeamReply): void {
    if (!/^[\w-]+$/.test(id) || !fs.existsSync(path.join(this.dir, `${id}.json`))) return;
    const file = path.join(this.dir, `${id}.answer`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(reply));
    fs.renameSync(`${file}.tmp`, file);
  }

  look(): TeamRequest[] {
    let names: string[];
    try {
      names = fs.readdirSync(this.dir).filter((name) => name.endsWith('.json'));
    } catch {
      return [];
    }
    for (const id of this.seen) if (!names.includes(`${id}.json`)) this.seen.delete(id);
    return names.flatMap((name) => {
      const id = name.slice(0, -'.json'.length);
      if (this.seen.has(id)) return [];
      this.seen.add(id);
      const file = path.join(this.dir, name);
      try {
        const request = JSON.parse(fs.readFileSync(file, 'utf8')) as TeamRequest;
        if (request.until >= Date.now()) return [request];
        fs.rmSync(file, { force: true });
      } catch (error) {
        console.warn('[Brandy] Could not read a request:', error);
      }
      return [];
    });
  }

  watch(onRequest: (request: TeamRequest) => void): void {
    this.timer = setInterval(() => this.look().forEach(onRequest), LOOK_EVERY_MS);
    this.timer.unref?.();
  }

  stop(): void {
    clearInterval(this.timer);
  }
}
