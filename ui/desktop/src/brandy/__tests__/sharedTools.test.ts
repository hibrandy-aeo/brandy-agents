import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { SharedTools } from '../sharedTools';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shared-tools-'));
const source = path.resolve(__dirname, '../../../../../brandy/marketing-tools/src/main.js');
const file = path.join(dir, 'brandy-tools');
fs.writeFileSync(
  file,
  `#!/bin/sh\necho $$ >> "${dir}/started"\nexec "${process.execPath}" "${source}" "$@"\n`
);
fs.chmodSync(file, 0o755);

let tools: SharedTools;
afterEach(() => tools.stop());

const ask = ({ BRANDY_TOOLS_URL, BRANDY_TOOLS_KEY }: Record<string, string>) =>
  fetch(`${BRANDY_TOOLS_URL}/search`, {
    method: 'POST',
    headers: { authorization: `Bearer ${BRANDY_TOOLS_KEY}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  }).then(({ status }) => status);

it.skipIf(process.platform === 'win32')(
  'comes back at the same address after a crash',
  async () => {
    tools = new SharedTools(file, dir, () => {});
    expect(tools.running()).toBe(false);
    const address = await tools.start();
    expect(tools.running()).toBe(true);
    expect(await ask(address)).toBe(200);
    expect(await ask({ ...address, BRANDY_TOOLS_KEY: 'guess' })).toBe(401);
    process.kill(Number(fs.readFileSync(path.join(dir, 'started'), 'utf8')), 'SIGKILL');
    await expect(ask(address)).rejects.toThrow();
    await vi.waitFor(async () => expect(await ask(address)).toBe(200), {
      timeout: 5000,
      interval: 100,
    });
  },
  10_000
);

it('says so when it cannot start', async () => {
  tools = new SharedTools(path.join(dir, 'missing'), dir, () => {});
  await expect(tools.start()).rejects.toThrow();
  expect(tools.running()).toBe(false);
});
