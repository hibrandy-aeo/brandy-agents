import type { Computer } from '../../../brandy/api';

export interface Suggested {
  repo: string;
  /** The first file, for a model that comes in parts. */
  file: string;
  name: string;
  about: string;
  license: string;
  /** Bytes of the model itself, which have to be in memory while it works. */
  model: number;
  /** Bytes of the part that looks at pictures. */
  eyes: number;
  /** Bytes that can stay on the drive. */
  table?: number;
  /** Bytes that it goes through for each piece of a word. Usually all of the model. */
  perWord?: number;
}

const GB = 2 ** 30;
/** Most of a mixture of experts rests while a word is made. */
const EXPERTS = 0.11;

const onMac = window.electron?.platform === 'darwin';
const BONSAI = onMac ? 5993834848 : 7673194848;

/** Models that use tools well and are free for business, the strongest first. Checked 25 Dec 2026. */
export const SUGGESTED: Suggested[] = [
  {
    repo: 'meta-models/Muse-Glimmer-1.5-30B-GGUF',
    file: 'Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf',
    name: 'Muse Glimmer 1.5 30B',
    about: 'By Meta. The strongest at long jobs with many steps.',
    license: 'Apache 2.0',
    model: 15686273440,
    eyes: 1664293760,
  },
  {
    repo: 'unsloth/Qwen4-35B-A3B-GGUF',
    file: 'UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf',
    name: 'Qwen4 35B',
    about: 'By Alibaba. Strong and quick, but it needs a lot of memory.',
    license: 'Apache 2.0',
    model: 23664328800,
    eyes: 899283200,
    table: 11520258240,
    perWord: 23664328800 * EXPERTS,
  },
  {
    repo: 'prism-ml/Ternary-Bonsai-2.5-27B-GGUF',
    file: `Ternary-Bonsai-2.5-27B-${onMac ? 'PTQ1_0' : 'Q2_0'}.gguf`,
    name: 'Bonsai 2.5 27B',
    about: 'By PrismML. A large model packed into the room of a small one.',
    license: 'Apache 2.0',
    model: BONSAI,
    eyes: 629246976,
    // Unpacking it takes more work than its size suggests. Measured on an RTX 3050.
    perWord: BONSAI * 1.75,
  },
  {
    repo: 'unsloth/Qwen3.6-35B-A3B-GGUF',
    file: 'Qwen3.6-35B-A3B-UD-Q4_K_M.gguf',
    name: 'Qwen 3.6 35B',
    about: 'By Alibaba. Strong and quick, for computers with 32 GB.',
    license: 'Apache 2.0',
    model: 22134528992,
    eyes: 899283680,
    perWord: 22134528992 * EXPERTS,
  },
  {
    repo: 'ornith-ai/Ornith-1.5-9B-GGUF',
    file: 'Ornith-1.5-9B-Q4_K_M.gguf',
    name: 'Ornith 1.5 9B',
    about: 'By Ornith AI. Made for agents that work with tools.',
    license: 'MIT',
    model: 5780090816,
    eyes: 921704672,
  },
  {
    repo: 'unsloth/gemma-4-12B-it-qat-GGUF',
    file: 'gemma-4-12B-it-qat-UD-Q4_K_XL.gguf',
    name: 'Gemma 4 12B',
    about: 'By Google. Writes naturally, in many languages.',
    license: 'Apache 2.0',
    model: 6716356800,
    eyes: 175115840,
  },
  {
    repo: 'unsloth/Qwen3.5-9B-GGUF',
    file: 'Qwen3.5-9B-Q4_K_M.gguf',
    name: 'Qwen 3.5 9B',
    about: 'By Alibaba. Everyday marketing work.',
    license: 'Apache 2.0',
    model: 5680522464,
    eyes: 918166080,
  },
  {
    repo: 'unsloth/Qwen3.5-4B-GGUF',
    file: 'Qwen3.5-4B-Q4_K_M.gguf',
    name: 'Qwen 3.5 4B',
    about: 'By Alibaba. Small. Short posts and simple checks.',
    license: 'Apache 2.0',
    model: 2740937888,
    eyes: 672423616,
  },
];

/** Bytes to download. */
export const sizeOf = ({ model, eyes, table = 0 }: Suggested): number => model + eyes + table;

/** Bytes a second that reach the calculating part. The usual share of what the maker promises. */
const PROCESSOR = 35e9;
function cardPace({ name, memory }: NonNullable<Computer['card']>): number {
  if (name.startsWith('Apple')) {
    const chip = [/ultra/i, /max/i, /pro/i].findIndex((kind) => kind.test(name));
    return [800e9, 400e9, 200e9][chip] * 0.75 || 75e9;
  }
  const steps = [
    [20, 900e9],
    [14, 450e9],
    [10, 360e9],
    [7, 224e9],
  ];
  return (steps.find(([size]) => memory >= size * GB)?.[1] ?? 170e9) * 0.65;
}

/** What the system and the other programs leave over. */
const freeMemory = (memory: number) => Math.max(memory * 0.6, memory - 6.5 * GB);
/** What the job itself needs beside the model. A computer with more memory gets longer jobs. */
const jobIn = (memory: number) => (memory >= 30 * GB ? 2.5e9 : memory >= 14 * GB ? 1.5e9 : 1e9);

const cardOf = ({ card }: Computer) => (card && !card.shared ? card : null);

/** Room on a card of its own. A Mac has one memory for everything. */
function cardRoom(computer: Computer): number {
  const card = cardOf(computer);
  if (!card) return 0;
  return card.name.startsWith('Apple')
    ? freeMemory(computer.memory)
    : Math.max(0, card.free - 1.5e9);
}

const memoryFor = (computer: Computer) =>
  freeMemory(computer.memory) +
  (cardOf(computer)?.name.startsWith('Apple') ? 0 : cardRoom(computer));

export const runsHere = (model: Suggested, computer: Computer): boolean =>
  computer.canRun && model.model + model.eyes + jobIn(computer.memory) <= memoryFor(computer);

/** Words a second, worked out from the size of the model and the parts of the computer. */
export function paceOf(model: Suggested, computer: Computer): number {
  const card = cardOf(computer);
  const onCard = Math.min(1, cardRoom(computer) / model.model);
  const seconds =
    (model.perWord ?? model.model) *
    ((card ? onCard / cardPace(card) : 0) + (1 - onCard) / PROCESSOR);
  return wordsOf(1 / seconds);
}

/** Models count in pieces of words. */
export const wordsOf = (tokens: number): number => tokens * 0.75;

/** Under this, a job of a few steps takes so long that people give up on it. */
const PLEASANT = 9;

/** Something that stays at hand all day leaves most of the memory to the other programs. */
export const isLight = (size: number, computer: Computer): boolean => size <= computer.memory / 4;

/** The strongest model that still works at a pleasant pace here. */
export function bestFor(computer: Computer): Suggested | null {
  const possible = SUGGESTED.filter((model) => runsHere(model, computer));
  return (
    possible.find((model) => paceOf(model, computer) >= PLEASANT) ??
    possible.sort((a, b) => a.model - b.model)[0] ??
    null
  );
}

/** The best model here and how many times faster it is, when the difference is one to feel. */
export function fasterThan(id: string, computer: Computer): { name: string; times: number } | null {
  const current = SUGGESTED.find(({ repo }) => id.startsWith(repo));
  const best = bestFor(computer);
  if (!current || !best) return null;
  const times = Math.round(paceOf(best, computer) / paceOf(current, computer));
  return times >= 3 ? { name: best.name, times } : null;
}

export function paceWord(words: number): string {
  if (words >= 12) return 'Fast';
  return words >= 5 ? 'Steady' : 'Slow';
}

/** Why this one, in terms of what is in the computer. */
export function whyBest(model: Suggested, computer: Computer): string {
  const card = cardOf(computer);
  if (card?.name.startsWith('Apple')) return 'The strongest model that is still quick on this Mac.';
  if (!card) return 'The strongest model that is still quick on your processor.';
  return model.model <= cardRoom(computer)
    ? 'It fits on your graphics card, so it answers fast.'
    : 'Most of it fits on your graphics card, so it answers at a good pace.';
}

/** Memory that a computer should have for it, in the sizes that shops sell. */
export function needs(model: Suggested): string {
  const sizes = [8, 16, 24, 32, 48, 64, 96];
  const enough = sizes
    .map((size) => size * GB)
    .find((memory) => freeMemory(memory) >= model.model + model.eyes + jobIn(memory));
  return `Needs about ${enough ? enough / GB : 128} GB of memory.`;
}
