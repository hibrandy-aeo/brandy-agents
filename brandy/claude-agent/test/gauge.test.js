import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Gauge } from '../src/gauge.js';

function setUp(id) {
  const config = mkdtempSync(path.join(os.tmpdir(), 'gauge-'));
  const dir = path.join(config, 'brandy', 'claude-gauge');
  return {
    gauge: new Gauge(config, { id }),
    files: () => readdirSync(dir),
    saved: (name) => JSON.parse(readFileSync(path.join(dir, `${name}.json`), 'utf8')),
  };
}
const usage = { method: 'session/update', params: { update: { sessionUpdate: 'usage_update', used: 48_000, size: 200_000 } } };

test('keeps how full the chat is, and passes the message on', () => {
  const { gauge, saved } = setUp('20261229_1');
  assert.equal(gauge.read(usage), false);
  assert.deepEqual(saved('chat-20261229_1'), { used: 48_000, size: 200_000 });
});

test('keeps what the models are called, which tells the version behind a short name', () => {
  const { gauge, saved } = setUp('');
  const options = [{ value: 'opus', name: 'Opus 5.6' }, { value: 'sonnet', name: 'Sonnet 5.6' }];
  assert.equal(gauge.read({ id: 1, result: { sessionId: 'a', configOptions: [{ id: 'effort', options: [] }, { id: 'model', options }] } }), false);
  assert.deepEqual(saved('models'), { opus: 'Opus 5.6', sonnet: 'Sonnet 5.6' });
});

test('keeps nothing before it knows the chat', () => {
  const { gauge, files } = setUp('');
  gauge.read(usage);
  assert.deepEqual(files(), []);
});

test('keeps how much of the plan is used, without what it does not know', () => {
  const { gauge, saved } = setUp('');
  const resetsAt = '2026-12-29T10:00:00.000Z';
  const pools = [
    { poolId: 'plan', label: 'Plan usage', meters: [{ label: '5-hour limit', usedPercent: 32.5, resetsAt }, { label: 'Weekly limit' }] },
    { poolId: 'seven_day_opus', label: 'Opus weekly', meters: [{ label: 'Weekly limit', usedPercent: 4 }] },
    { poolId: 'extra_usage', label: 'Extra usage', meters: [{ label: 'Extra', usedPercent: 1 }] },
  ];
  assert.equal(gauge.read({ method: 'quota/status_update', params: { pools } }), true);
  assert.deepEqual(saved('plan').limits, [
    { name: '5-hour limit', used: 32.5, resetsAt },
    { name: 'Opus weekly', used: 4 },
  ]);
});
