/** Tells whether this computer has the memory for a model right now, before any of it is loaded. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import type { Card } from './api';
import type { ModelFiles } from './localModels';

const run = promisify(execFile);
const GB = 2 ** 30;
const MB = 2 ** 20;
/** The model program leaves this much of a graphics card to others. */
const LEFT_ON_CARD = GB;
/** What the program itself takes, also when the whole model is on the card. */
const PROGRAM = GB / 2;
const ROOM_FOR_EYES = 3 * GB;

/** The memory of this computer, for the programs that need a lot of it. */
export interface Memory {
  total: number;
  free: () => number;
  /** What one large program can still get. A Mac packs the memory of the others together. */
  inReach: () => number;
  /** How long a model with nothing to do may stay. */
  restsAfter: () => number;
  /** Asks the rest of the app to give back what it does not need now. */
  makeRoom: () => void;
}

/** What stays free for the system and the other programs, so that the computer keeps going. */
export const reserveOf = (total: number) => Math.min(Math.max(total * 0.1, GB), 4 * GB);

/** With less than this the computer is about to use its disk as memory, and almost stops. */
export const dangerOf = (total: number) => reserveOf(total) * 0.75;

/** What a model needs besides its own size, as the program that runs it works it out. */
export async function measureWork(
  program: string,
  model: ModelFiles,
  context: number
): Promise<number> {
  try {
    const { stdout } = await run(
      program,
      [
        ...['fit-params', '-m', model.parts[0], '-c', String(context), '-np', '1'],
        ...['--device', 'none', '--fit-print', 'on'],
      ],
      { timeout: 20_000, windowsHide: true }
    );
    const rows = [...stdout.matchAll(/^\S+ \d+ (\d+) (\d+)\s*$/gm)];
    if (rows.length > 0) {
      return rows.reduce((sum, [, talk, work]) => sum + Number(talk) + Number(work), 0) * MB;
    }
  } catch (error) {
    console.warn('[Brandy] Could not work out what the model needs:', error);
  }
  return model.size * 0.25 + GB;
}

const freeOn = (cards: Card[]) => cards.reduce((sum, { free }) => sum + free, 0);

export const eyesFitOnCard = ({ size }: ModelFiles, cards: Card[]) =>
  freeOn(cards) - size >= ROOM_FOR_EYES;

/** The memory of an Apple chip or a shared chip is the memory of the computer. */
const hasOwnMemory = ({ name, shared }: Card) => !shared && !name.startsWith('Apple');

/** How much of the computer's own memory goes to the model. The rest fits on the cards. */
export function neededFor(model: ModelFiles, work: number, cards: Card[]): number {
  const eyes = model.eyes ? (fs.statSync(model.eyes, { throwIfNoEntry: false })?.size ?? 0) : 0;
  const own = cards.filter(hasOwnMemory);
  const onCards = Math.max(0, freeOn(own) - LEFT_ON_CARD * own.length);
  const [there, here] = eyesFitOnCard(model, own) ? [eyes, 0] : [0, eyes];
  return Math.max(model.size + work + there - onCards, 0) + here + PROGRAM;
}
