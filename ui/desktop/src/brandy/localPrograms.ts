/** Finds which of the model programs that ship with the app runs best on this computer. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Card, Computer } from './api';

type Run = (file: string, args: string[]) => Promise<string>;

export interface Programs {
  /** Best first. The next one is for when the one before does not start. */
  files: string[];
  /** What the first program can calculate on, besides the processor. */
  cards: Card[];
}

const run: Run = (file, args) =>
  new Promise((resolve, reject) =>
    execFile(file, args, { timeout: 20_000, windowsHide: true }, (error, out) =>
      error ? reject(error) : resolve(out)
    )
  );

/** The rest are chips that share the memory of the computer. Those are no faster than its processor. */
const REAL_CARD =
  /nvidia|geforce|quadro|\brtx\b|tesla|radeon\S* (rx|pro|vii)\b|arc\S* (pro )?[ab]\d/i;

export function parseCards(listing: string): Card[] {
  return [...listing.matchAll(/^\s+(\S+): (.+) \((\d+) MiB, (\d+) MiB free\)$/gm)].map(
    ([, id, name, total, free]) => ({
      id,
      name: name.replace(/\((R|TM)\)/gi, ''),
      memory: Number(total) * 2 ** 20,
      free: Number(free) * 2 ** 20,
      shared: !name.startsWith('Apple') && !REAL_CARD.test(name),
    })
  );
}

/** Builds are named after what they need from the processor, the most demanding first. */
async function buildsFor(binDir: string, exec: Run): Promise<string[]> {
  const file = (name: string) =>
    path.join(binDir, process.platform === 'win32' ? `${name}.exe` : name);
  if (process.platform === 'darwin') return [file('llama-metal-m1')];

  const features = async (...code: string[]) => (await exec(file('featcode'), code)).split(/\s+/);
  const [mine] = await features();
  const here = new Set(await features(mine));
  const runs = async (code: string) =>
    (await features(code)).every((feature) => !feature || here.has(feature));
  const pick = async (kind: string, codes: string[]) => {
    for (const code of codes) if (await runs(code)) return [file(`llama-${kind}-${code}`)];
    return [];
  };
  return [
    ...(await pick('vulkan', ['klxrk', 'ylkkk'])),
    ...(await pick('cpu', ['ylkkk', 'kkkkk'])),
  ];
}

export async function findPrograms(binDir: string, exec: Run = run): Promise<Programs> {
  if (process.platform === 'darwin' && process.arch !== 'arm64') return { files: [], cards: [] };
  const builds = (await buildsFor(binDir, exec)).filter((file) => fs.existsSync(file));
  for (const [index, file] of builds.entries()) {
    try {
      const listing = await exec(file, ['serve-child', '--list-devices']);
      return { files: builds.slice(index), cards: parseCards(listing) };
    } catch (error) {
      // A computer without a graphics driver cannot start the program that uses one.
      console.warn(`[Brandy] ${path.basename(file)} does not start here:`, error);
    }
  }
  return { files: [], cards: [] };
}

/** Other programs use the cards as well, so what is free on them changes. */
export async function lookAgain(programs: Programs, exec: Run = run): Promise<Programs> {
  if (programs.cards.length === 0) return programs;
  try {
    const listing = await exec(programs.files[0], ['serve-child', '--list-devices']);
    return { ...programs, cards: parseCards(listing) };
  } catch {
    return programs;
  }
}

export function describeComputer({ files, cards }: Programs): Computer {
  const [first] = os.cpus();
  const real = cards.filter((card) => !card.shared).sort((a, b) => b.memory - a.memory);
  return {
    memory: os.totalmem(),
    processor:
      first?.model
        .replace(/\((R|TM)\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim() ?? '',
    card: real[0] ?? cards[0] ?? null,
    canRun: files.length > 0,
  };
}
