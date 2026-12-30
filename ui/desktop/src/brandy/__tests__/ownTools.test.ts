import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWN_TOOLS, RARE_TOOLS } from '../ownTools';

const PROGRAM = path.resolve(__dirname, '../../../../../brandy/marketing-tools/src/main.js');

function toolsOf(job: string): string[] {
  const ask = (id: number, method: string, params = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const answers = execFileSync(process.execPath, [PROGRAM, job], {
    input: `${ask(1, 'initialize', { protocolVersion: '2025-06-18' })}\n${ask(2, 'tools/list')}\n`,
    encoding: 'utf8',
    timeout: 10_000,
    env: { ...process.env, BRANDY_CONFIG_DIR: __dirname },
  });
  const list = answers
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { id: number; result: { tools: { name: string }[] } })
    .find(({ id }) => id === 2);
  return list!.result.tools.map(({ name }) => name);
}

describe('the tools of the app', () => {
  it.each([
    ['marketing', ''],
    ['marketing', 'lead'],
    ['threads', 'threads'],
    ['memory', 'memory'],
    ['buddy', 'buddy'],
    ['chrome', 'chrome'],
  ])('has every tool of %s (%s) at hand from the first step', (source, job) => {
    const names = toolsOf(job).map((tool) => `${source}__${tool}`);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !OWN_TOOLS.includes(name))).toEqual([]);
  });

  it('has the rare ones among them', () => {
    expect(RARE_TOOLS.flat().filter((name) => !OWN_TOOLS.includes(name))).toEqual([]);
  });
});
