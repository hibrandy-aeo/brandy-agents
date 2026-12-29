/**
 * Keeps the skills of other AI tools out of what a model has to read. The engine lists every skill
 * in the user's home folder with every message and has no setting against it. Some people have
 * hundreds, which is more than a model on their computer can take in, and online it costs money
 * each time. Asking for one by name works.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { readStore, writeStore } from './store';

const FOLDERS = ['.agents/skills', '.claude/skills', '.config/agents/skills', '.goose/skills'];
const LIST = '# Skills\n\nYou have these skills at your disposal.';
const LIST_IN_JSON = JSON.stringify(LIST).slice(1, -1);
/** Reading hundreds of files takes a moment, and these rarely change during a job. */
const FRESH = 5 * 60_000;

async function nameIn(file: string): Promise<string[]> {
  const header = (await fs.readFile(file, 'utf8')).split('---')[1] ?? '';
  const name = header.match(/^name:\s*(["']?)(.+?)\1\s*$/m)?.[2];
  return name ? [name] : [];
}

/** Looks where the engine looks: in every folder that is not hidden, also behind links. */
async function skillNames(dir: string, seen = new Set<string>()): Promise<string[]> {
  const names: string[] = [];
  try {
    const real = await fs.realpath(dir);
    if (seen.has(real)) return names;
    seen.add(real);
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.name === 'SKILL.md') names.push(...(await nameIn(file)));
      else if (!entry.isFile() && !entry.name.startsWith('.')) {
        names.push(...(await skillNames(file, seen)));
      }
    }
  } catch {
    // The engine skips what it cannot read too.
  }
  return names;
}

const allNames = async (folders: string[]) =>
  (await Promise.all(folders.map((folder) => skillNames(folder)))).flat();

function without(name: string, text: string, list: number): string {
  const from = text.indexOf(`\n- ${name}: `, list);
  if (from < 0) return text;
  const ends = ['\n- ', '\n\n'].map((end) => text.indexOf(end, from + 1)).filter((at) => at > 0);
  return text.slice(0, from) + text.slice(Math.min(...ends, text.length));
}

export class OtherSkills {
  private names: Promise<string[]> = Promise.resolve([]);
  private readAt = -Infinity;

  constructor(
    private readonly home: string,
    /** Where the skills are that the user has in this app. */
    private readonly ours: string[],
    private readonly configDir: string
  ) {}

  private read(): Promise<string[]> {
    if (Date.now() - this.readAt > FRESH) {
      this.readAt = Date.now();
      this.names = allNames(FOLDERS.map((folder) => path.join(this.home, folder)));
    }
    return this.names;
  }

  private wanted(): string[] {
    const store = readStore(this.configDir, 'skills') as { wanted?: string[] } | null;
    return store?.wanted ?? [];
  }

  private async states(): Promise<Record<string, boolean>> {
    const [others, ours] = await Promise.all([this.read(), allNames(this.ours)]);
    const wanted = this.wanted();
    return Object.fromEntries(
      others.filter((name) => !ours.includes(name)).map((name) => [name, wanted.includes(name)])
    );
  }

  /** The names, and which of them the user wants agents to pick by themselves. */
  async list(): Promise<Record<string, boolean>> {
    this.readAt = -Infinity;
    return this.states();
  }

  want(name: string, on: boolean): void {
    const rest = this.wanted().filter((other) => other !== name);
    writeStore(this.configDir, 'skills', { wanted: on ? [...rest, name] : rest });
  }

  private async unwanted(): Promise<string[]> {
    return Object.entries(await this.states()).flatMap(([name, wanted]) => (wanted ? [] : [name]));
  }

  /** Each service has another place for the instructions in a request, so this looks at all. */
  async leaveOut(request: string): Promise<string> {
    if (!request.includes(LIST_IN_JSON)) return request;
    const names = await this.unwanted();
    return JSON.stringify(
      JSON.parse(request, (_key, value) => {
        const list = typeof value === 'string' ? value.indexOf(LIST) : -1;
        return list < 0 ? value : names.reduce((rest, name) => without(name, rest, list), value);
      })
    );
  }
}
