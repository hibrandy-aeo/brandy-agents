import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OWN_PART } from '../reuse';
import { SharedStart, type Ask } from '../sharedStart';

const SHARED = 'Be kind. '.repeat(400);
const words = (text: string) => [...text].map((letter) => letter.charCodeAt(0));

let folder: string;
let asked: string[];
let broken: string;

/** Stands in for the model program. One letter is one word. */
const ask: Ask = async (place, body) => {
  const step = place.replace('/slots/0?action=', '');
  asked.push(step);
  if (step === broken) throw new Error('no');
  if (step === '/apply-template') {
    const said = body.messages as { content: string }[];
    return { prompt: said.map(({ content }) => content).join('') };
  }
  if (step === '/tokenize') return { tokens: words(String(body.content)) };
  if (step === '/completion') asked.push(String((body.prompt as number[]).length));
  if (step === 'save') fs.writeFileSync(path.join(folder, String(body.filename)), 'x'.repeat(100));
  return {};
};

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-starts-'));
  asked = [];
  broken = '';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(folder, { recursive: true, force: true });
});

const request = (first: string, system = SHARED) => ({
  messages: [
    { role: 'system', content: system },
    { role: 'user', content: first },
  ],
});
const make = (memory = 0, madeWith = 'model') => new SharedStart(folder, madeWith, memory);
const steps = async (start: SharedStart, session: string, what = request(session)) => {
  asked = [];
  await start.prepare(session, what, ask);
  return asked.filter((step) => !['/apply-template', '/tokenize'].includes(step));
};
const LENGTH = String(SHARED.length - 2);

it('reads the start once, and never puts the last chat into the file', async () => {
  const start = make();
  expect(await steps(start, 'a')).toEqual(['/completion', LENGTH, 'save']);
  expect(await steps(start, 'a')).toEqual([]);
  expect(await steps(start, 'b')).toEqual(['/completion', '1', 'restore']);
  expect(await steps(make(), 'c')).toEqual(['restore']);
  expect(fs.readdirSync(folder)).toHaveLength(1);
});

it('stops where the part of one agent begins', async () => {
  const start = make();
  await steps(start, 'a', request('a', `${SHARED}${OWN_PART}writer.`));
  const other = request('b', `${SHARED}${OWN_PART}researcher.`);
  expect(await steps(start, 'b', other)).toEqual(['/completion', '1', 'restore']);
});

it('leaves a chat alone that the model still has in mind', async () => {
  const start = make(300);
  for (const session of ['a', 'b', 'c']) await steps(start, session);
  expect(await steps(start, 'b')).toEqual([]);
  expect(await steps(start, 'c')).toEqual([]);
  await steps(start, 'd');
  expect(await steps(start, 'a')).toEqual(['/completion', '1', 'restore']);
});

it('does nothing for a short start', async () => {
  expect(await steps(make(), 'a', request('a', 'Be kind.'))).toEqual([]);
});

it('reads again what another model made, or what cannot be used', async () => {
  await steps(make(), 'a');
  expect(await steps(make(0, 'other model'), 'a')).toContain('save');
  broken = 'restore';
  expect(await steps(make(), 'b')).toEqual(['restore', '/completion', LENGTH, 'save']);
  broken = 'save';
  expect(await steps(make(0, 'third model'), 'a')).toEqual(['/completion', LENGTH, 'save']);
  expect(fs.readdirSync(folder)).toHaveLength(2);
});

it('keeps the three starts used last', async () => {
  for (const [index, model] of ['one', 'two', 'three', 'four'].entries()) {
    vi.setSystemTime(Date.now() + index * 1000);
    await steps(make(0, model), 'a');
  }
  vi.useRealTimers();
  expect(fs.readdirSync(folder)).toHaveLength(3);
});

it('does not fill the last of the disk', async () => {
  vi.spyOn(fs.promises, 'statfs').mockResolvedValue({ bavail: 1000, bsize: 4096 } as fs.StatsFs);
  expect(await steps(make(), 'a')).toEqual([]);
});
