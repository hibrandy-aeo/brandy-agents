import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { getSdk } from '../src/sdk.js';

function entry(name, text) {
  const head = Buffer.alloc(512);
  head.write(name, 0);
  head.write(text.length.toString(8).padStart(11, '0'), 124);
  return Buffer.concat([head, Buffer.from(text.padEnd(512 * Math.ceil(text.length / 512), '\0'))]);
}

function setUp() {
  const archive = gzipSync(
    Buffer.concat([
      entry('package/README.md', 'x'.repeat(700)),
      entry('package/sdk.mjs', 'export const query = 1;'),
      entry('package/LICENSE.md', 'All rights reserved'),
      Buffer.alloc(1024),
    ])
  );
  const config = mkdtempSync(path.join(os.tmpdir(), 'claude-sdk-'));
  const home = path.join(config, 'brandy', 'claude-agent-sdk');
  const asked = [];
  return {
    config,
    home,
    asked,
    wanted: { version: '1.2.3', integrity: `sha512-${createHash('sha512').update(archive).digest('base64')}` },
    get: async (url) => {
      asked.push(url);
      return new Response(archive);
    },
  };
}

test('gets the SDK once, with its license', async () => {
  const { config, home, asked, wanted, get } = setUp();
  mkdirSync(path.join(home, '1.2.2'), { recursive: true });
  const [file] = await Promise.all([getSdk(wanted, config, get), getSdk(wanted, config, get)]);
  assert.equal(readFileSync(file, 'utf8'), 'export const query = 1;');
  assert.deepEqual(readdirSync(path.join(home, '1.2.3')).sort(), ['LICENSE.md', 'sdk.mjs']);
  assert.deepEqual(readdirSync(home), ['1.2.3']);
  asked.length = 0;
  assert.equal(await getSdk(wanted, config, get), file);
  assert.deepEqual(asked, []);
});

test('keeps nothing that is not exactly the expected package', async () => {
  const { config, home, wanted, get } = setUp();
  await assert.rejects(getSdk({ ...wanted, integrity: 'sha512-other' }, config, get), /not the one/);
  await assert.rejects(getSdk(wanted, config, async () => new Response('', { status: 503 })), /503/);
  assert.equal(existsSync(home), false);
});
