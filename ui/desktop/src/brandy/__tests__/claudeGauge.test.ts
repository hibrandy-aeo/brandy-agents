import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, expect, it } from 'vitest';
import { readClaudeGauge, readClaudeNames } from '../claudeGauge';

let config: string;
const write = (name: string, value: unknown) =>
  fs.writeFileSync(
    path.join(config, 'brandy', 'claude-gauge', `${name}.json`),
    JSON.stringify(value)
  );
beforeEach(() => {
  config = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-'));
  fs.mkdirSync(path.join(config, 'brandy', 'claude-gauge'), { recursive: true });
});

it('tells what the models are called', () => {
  expect(readClaudeNames(config)).toEqual({});
  write('models', { opus: 'Opus 5.6' });
  expect(readClaudeNames(config)).toEqual({ opus: 'Opus 5.6' });
});

it('knows nothing before Claude said something', () => {
  expect(readClaudeGauge(config, 'a')).toEqual({ room: null, limits: [] });
});

it('tells how full a chat is, and only the limits that still count', () => {
  const later = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  write('chat-a', { used: 48_000, size: 200_000 });
  write('plan', {
    limits: [
      { name: '5-hour limit', used: 80, resetsAt: past },
      { name: 'Weekly limit', used: 12, resetsAt: later },
    ],
  });
  expect(readClaudeGauge(config, 'a')).toEqual({
    room: { used: 48_000, size: 200_000 },
    limits: [{ name: 'Weekly limit', used: 12, resetsAt: later }],
  });
});
