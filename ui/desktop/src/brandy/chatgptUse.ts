/**
 * What the agents took of the user's ChatGPT plan, step by step and without a word of what was said.
 * It stays on this computer. OpenAI doesn't let an app ask for this.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ChatGptUseState } from './api';

const HOUR = 60 * 60_000;
const WINDOW = 5 * HOUR;
const KEEP = 7 * 24 * HOUR;

export interface Step {
  at: number;
  thread: string;
  model: string;
  /** In tokens. What OpenAI knew already counts far less against the plan. */
  read: number;
  known: number;
  kept: number;
  wrote: number;
  /** What OpenAI says about text that it had to read again. */
  why?: string;
}

const NAMES: Record<number, string> = { 300: '5-hour limit', 10080: 'Weekly limit' };

export class ChatGptUse {
  private readonly file: string;
  private readonly steps: Step[];
  private limits: ChatGptUseState['limits'] = [];

  constructor(configDir: string) {
    this.file = path.join(configDir, 'brandy', 'chatgpt-use.jsonl');
    const all = this.read();
    this.steps = all.filter(({ at }) => Date.now() - at < KEEP);
    if (this.steps.length < all.length) fs.writeFileSync(this.file, this.steps.map(line).join(''));
  }

  note(step: Omit<Step, 'at'>): void {
    const noted = { at: Date.now(), ...step };
    this.steps.push(noted);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.appendFileSync(this.file, line(noted));
  }

  /** Some answers carry how full the limits of the plan are. */
  look(headers: globalThis.Headers): void {
    const limits = ['primary', 'secondary'].flatMap((which) => {
      const about = (what: string) => Number(headers.get(`x-codex-${which}-${what}`) ?? NaN);
      const [used, minutes, reset] = [
        about('used-percent'),
        about('window-minutes'),
        about('reset-at'),
      ];
      if (Number.isNaN(used)) return [];
      return [
        {
          name: NAMES[minutes] ?? 'Limit',
          used,
          ...(reset && { resetsAt: new Date(reset * 1000).toISOString() }),
        },
      ];
    });
    if (limits.length > 0) this.limits = limits;
  }

  state(thread: string): ChatGptUseState {
    const lately = this.steps.filter(({ at }) => Date.now() - at < WINDOW);
    return {
      steps: lately.length,
      here: lately.filter((step) => step.thread === thread).length,
      limits: this.limits.filter(({ resetsAt }) => !resetsAt || Date.parse(resetsAt) > Date.now()),
    };
  }

  private read(): Step[] {
    try {
      const lines = fs.readFileSync(this.file, 'utf8').split('\n').filter(Boolean);
      return lines.map((text) => JSON.parse(text) as Step);
    } catch {
      return [];
    }
  }
}

const line = (step: Step) => `${JSON.stringify(step)}\n`;
