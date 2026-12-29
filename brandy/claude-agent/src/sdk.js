// The Claude Agent SDK belongs to Anthropic and may not be passed on, so it is not in the app. This
// gets the one version that the app was made for from npm, the first time that Claude is used.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const FILES = ['sdk.mjs', 'LICENSE.md'];

function* filesIn(tar) {
  for (let at = 0; tar[at]; ) {
    const name = tar.toString('latin1', at, at + 100).split('\0', 1)[0];
    const size = parseInt(tar.toString('latin1', at + 124, at + 136), 8);
    yield [name, tar.subarray(at + 512, at + 512 + size)];
    at += 512 * (1 + Math.ceil(size / 512));
  }
}

/** Gives the place of the SDK's program file, and downloads it if it isn't there yet. */
export async function getSdk({ version, integrity }, configDir, get = fetch) {
  const home = path.join(configDir, 'brandy', 'claude-agent-sdk');
  const dir = path.join(home, version);
  const file = path.join(dir, FILES[0]);
  if (existsSync(file)) return file;

  const answer = await get(
    `https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk/-/claude-agent-sdk-${version}.tgz`,
    { signal: AbortSignal.timeout(90_000) }
  );
  if (!answer.ok) throw new Error(`Could not get the Claude Agent SDK from npm: ${answer.status}`);
  const archive = Buffer.from(await answer.arrayBuffer());
  if (`sha512-${createHash('sha512').update(archive).digest('base64')}` !== integrity)
    throw new Error('The Claude Agent SDK from npm is not the one that this app was made for.');

  const draft = `${dir}-${process.pid}`;
  mkdirSync(draft, { recursive: true });
  for (const [name, bytes] of filesIn(gunzipSync(archive)))
    if (FILES.includes(name.replace('package/', ''))) writeFileSync(path.join(draft, path.basename(name)), bytes);
  try {
    renameSync(draft, dir);
  } catch (error) {
    // Two chats can start at the same moment, and then the other one was faster.
    rmSync(draft, { recursive: true, force: true });
    if (!existsSync(file)) throw error;
  }
  for (const old of readdirSync(home))
    if (/^[\d.]+$/.test(old) && old !== version) rmSync(path.join(home, old), { recursive: true, force: true });
  return file;
}
