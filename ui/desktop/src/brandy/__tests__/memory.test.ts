import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Memories } from '../memory';

let config: string;
let memories: Memories;
beforeEach(() => {
  config = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-memory-'));
  memories = new Memories(config);
});
afterEach(() => fs.rmSync(config, { recursive: true, force: true }));

const mine = (text: string, at: string) => ({ text, at, by: 'you' as const });

it('keeps, changes and removes memories, newest first', () => {
  expect(memories.state()).toEqual({ on: true, items: [] });
  memories.save(mine('  We write in\nBritish English. ', '2026-01-01'));
  memories.save(mine('No emojis.', '2026-01-02'));
  memories.save(mine('No emojis.', '2026-01-02'));
  const [emojis, english] = memories.state().items;
  expect([emojis.text, english.text]).toEqual(['No emojis.', 'We write in British English.']);
  memories.save({ ...english, text: 'We write in US English.', at: '2026-01-03' });
  expect(memories.state().items.map(({ text }) => text)).toEqual([
    'We write in US English.',
    'No emojis.',
  ]);
  memories.remove([english.id]);
  expect(memories.state().items).toEqual([emojis]);
});

it('remembers that it was turned off', () => {
  memories.turn(false);
  expect(new Memories(config).state().on).toBe(false);
});

it('never touches a file outside its folder, and skips a broken one', () => {
  expect(() => memories.remove(['../memory'])).toThrow('Unknown memory');
  expect(() => memories.save(mine('  ', '2026-01-01'))).toThrow('first');
  memories.save(mine('Fine.', '2026-01-01'));
  fs.writeFileSync(path.join(config, 'brandy', 'memory', 'bad.json'), '{');
  expect(memories.state().items).toHaveLength(1);
});
