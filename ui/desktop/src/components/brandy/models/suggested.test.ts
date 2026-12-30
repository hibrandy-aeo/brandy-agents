import { describe, expect, it, vi } from 'vitest';
import type { Card, Computer } from '../../../brandy/api';
import {
  bestFor,
  fasterThan,
  isLight,
  needs,
  paceOf,
  paceWord,
  runsHere,
  SUGGESTED,
  whyBest,
} from './suggested';

vi.hoisted(() => Object.assign(window.electron, { platform: 'win32' }));

const GB = 2 ** 30;
const card = (name: string, gb: number, shared = false): Card => ({
  id: 'Vulkan0',
  name,
  memory: gb * GB,
  free: gb * GB * 0.88,
  shared,
});
const computer = (memory: number, one: Card | null = null): Computer => ({
  memory: memory * GB * 0.97,
  processor: 'AMD Ryzen 5 7500F',
  card: one,
  canRun: true,
});
const best = (one: Computer) => bestFor(one)?.name;
const named = (name: string) => SUGGESTED.find((model) => model.name.startsWith(name))!;

describe('the best model for a computer', () => {
  it.each([
    ['8 GB, no card', computer(8), 'Qwen 3.5 4B'],
    ['16 GB, no card', computer(16), 'Qwen 3.5 4B'],
    ['32 GB, no card', computer(32), 'Qwen 3.6 35B'],
    ['16 GB and an RTX 3050', computer(16, card('NVIDIA GeForce RTX 3050', 8)), 'Ornith 1.5 9B'],
    ['32 GB and an RTX 4070', computer(32, card('NVIDIA GeForce RTX 4070', 12)), 'Qwen4 35B'],
    [
      '64 GB and an RTX 4090',
      computer(64, card('NVIDIA GeForce RTX 4090', 24)),
      'Muse Glimmer 1.5 30B',
    ],
    ['a Mac with M2 and 8 GB', computer(8, card('Apple M2', 5)), 'Qwen 3.5 4B'],
    ['a Mac with M4 Pro and 48 GB', computer(48, card('Apple M4 Pro', 36)), 'Qwen4 35B'],
    ['a Mac with M4 Max and 64 GB', computer(64, card('Apple M4 Max', 48)), 'Muse Glimmer 1.5 30B'],
  ])('%s', (_, one, name) => expect(best(one)).toBe(name));

  it('does not count a chip that shares the memory', () => {
    const shared = computer(16, card('Intel UHD Graphics 770', 8, true));
    expect(paceOf(named('Qwen 3.5 9B'), shared)).toBe(paceOf(named('Qwen 3.5 9B'), computer(16)));
  });

  it('has none for a computer that cannot run models', () => {
    expect(bestFor({ ...computer(32), canRun: false })).toBeNull();
  });
});

it('says what to expect, in words', () => {
  const mine = computer(16, card('NVIDIA GeForce RTX 3050', 8));
  const words = (name: string) => paceWord(paceOf(named(name), mine));
  expect([words('Ornith'), words('Gemma'), words('Bonsai')]).toEqual(['Fast', 'Fast', 'Slow']);
  expect(runsHere(named('Qwen4'), mine)).toBe(false);
  expect(runsHere(named('Muse'), mine)).toBe(false);
  expect(whyBest(named('Ornith'), mine)).toContain('graphics card');
  expect(fasterThan('prism-ml/Ternary-Bonsai-2.5-27B-GGUF:Q2_0', mine)).toEqual({
    name: 'Ornith 1.5 9B',
    times: 4,
  });
  expect(fasterThan('unsloth/gemma-4-12B-it-qat-GGUF:Q4_K_XL', mine)).toBeNull();
  expect(fasterThan('my-own-model', mine)).toBeNull();
  expect(needs(named('Muse'))).toBe('Needs about 32 GB of memory.');
});

it.each([
  ['the small one on 16 GB', 16, 'Qwen 3.5 4B', true],
  ['the 9B one on 16 GB', 16, 'Qwen 3.5 9B', false],
  ['the 9B one on 32 GB', 32, 'Qwen 3.5 9B', true],
])('knows what may stay in memory all day: %s', (_, memory, name, light) =>
  expect(isLight(named(name).model, computer(memory))).toBe(light)
);
