import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { RamUse } from './api';

const run = promisify(execFile);
const MINUTE = 60_000;
/** With less than this share free, a computer starts to use its disk as memory. */
const LOW = 0.12;
/** A Mac packs the memory of programs that do nothing, which it does not count as free. */
const PACKED_ON_MAC = 0.3;

export interface RunningProgram {
  id: number;
  parent: number;
  bytes: number;
  /** When it started. Windows gives the number of a program that ended to a new one. */
  started: number;
  name: string;
}

const LIST_WINDOWS = `Get-CimInstance Win32_Process | ForEach-Object {
  $began = if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 }
  $bytes = if ($_.Name -like 'llama*') { $_.WorkingSetSize } else { [Math]::Min($_.WorkingSetSize, $_.PrivatePageCount) }
  '{0} {1} {2} {3} {4}' -f $_.ProcessId, $_.ParentProcessId, $bytes, $began, $_.Name
}`;

const toProgram = (line: string): RunningProgram => {
  const [id, parent, bytes, started, ...name] = line.trim().split(/\s+/);
  return {
    id: Number(id),
    parent: Number(parent),
    bytes: Number(bytes),
    started: Number(started),
    name: path.basename(name.join(' ')),
  };
};

async function listPrograms(): Promise<RunningProgram[]> {
  const options = { windowsHide: true, maxBuffer: 2 ** 24, timeout: 15_000 };
  if (process.platform === 'win32') {
    const { stdout } = await run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', LIST_WINDOWS],
      options
    );
    return stdout.trim().split('\n').map(toProgram);
  }
  const { stdout } = await run('ps', ['-axo', 'pid=,ppid=,rss=,comm='], options);
  return stdout
    .trim()
    .split('\n')
    .map((line) => toProgram(line.replace(/^(\s*\d+\s+\d+\s+)(\d+)/, '$1$2000 0')));
}

type Part = keyof RamUse;

function partOf(name: string, above: Part): Part {
  if (/^llama/i.test(name)) return 'model';
  if (/claude/i.test(name)) return 'claude';
  if (/^goose/i.test(name)) return 'chats';
  return above;
}

/** Adds up the app and everything it started. */
export function addUp(programs: RunningProgram[], root: number): RamUse {
  const use: RamUse = { app: 0, chats: 0, claude: 0, model: 0 };
  const add = (program: RunningProgram, above: Part) => {
    const part = partOf(program.name, above);
    use[part] += program.bytes;
    programs
      .filter(({ parent, started }) => parent === program.id && started >= program.started)
      .forEach((child) => add(child, part));
  };
  const app = programs.find(({ id }) => id === root);
  if (app) add(app, 'app');
  return use;
}

interface Room {
  total: number;
  free: number;
}

function lookAtMemory(): Room {
  const { total, free, available, fileBacked, purgeable, swapFree } = process.getSystemMemoryInfo();
  const unused = available ?? free + (fileBacked ?? 0) + (purgeable ?? 0);
  // Windows counts what it has promised to programs, and gives nothing more once that is full.
  const left = process.platform === 'win32' ? Math.min(unused, swapFree) : unused;
  return { total: total * 1024, free: left * 1024 };
}

/** Decides how soon what is not in use leaves the memory of the computer. */
export class Ram {
  private readonly file: string;

  constructor(
    configDir: string,
    private readonly look: () => Room = lookAtMemory
  ) {
    this.file = path.join(configDir, 'brandy', 'ram.json');
  }

  saves(): boolean {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')).save === true;
    } catch {
      return false;
    }
  }

  setSaves(save: boolean): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ save }));
  }

  free(): number {
    return this.look().free;
  }

  inReach(): number {
    const { free, total } = this.look();
    return process.platform === 'darwin' ? free + total * PACKED_ON_MAC : free;
  }

  private isLow(): boolean {
    const { free, total } = this.look();
    return free / total < LOW;
  }

  /** Whether chats should close as soon as they have nothing to do. */
  isTight(): boolean {
    return this.saves() || this.isLow();
  }

  /** A model takes long to come back, so it stays longer than a chat. */
  modelRestsAfter(): number {
    if (this.saves()) return MINUTE;
    return (this.isLow() ? 5 : 15) * MINUTE;
  }

  async use(): Promise<RamUse> {
    return addUp(await listPrograms(), process.pid);
  }
}
