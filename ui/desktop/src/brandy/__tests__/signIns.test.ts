import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { entriesOf, SignIns } from '../signIns';

const BLOCK = `oauth_creds_My Tool:
  client_id: c1
  token_response:
    access_token: old
    token_type: bearer
    expires_in: 3600
    refresh_token: r1
    scope: read write
  granted_scopes:
  - read
  token_received_at: 1
  issuer: null
`;
const CONFIG = `GOOSE_MODEL: x
extensions:
  memory:
    enabled: true
    type: stdio
    name: memory
  mytool:
    enabled: true
    type: streamable_http
    name: My Tool
    uri: https://tool.test/mcp
`;

let dir: string;
let answer: () => Response | Promise<Response>;
let asked: URLSearchParams[];
let changes: string[][];
let putBack: number;
let signIns: SignIns;
const file = (name: string) => path.join(dir, name);
const secrets = () => fs.readFileSync(file('secrets.yaml'), 'utf8');
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-sign-ins-'));
  asked = [];
  changes = [];
  putBack = 0;
  fs.writeFileSync(file('config.yaml'), CONFIG);
  fs.writeFileSync(file('secrets.yaml'), `OTHER_KEY: abc\n${BLOCK}`);
  const fetchUrl = vi.fn(async (url: string, init?: globalThis.RequestInit) => {
    if (url.includes('oauth-protected-resource')) {
      return json({
        resource: 'https://tool.test/mcp',
        authorization_servers: ['https://in.test'],
      });
    }
    if (url.includes('/.well-known/')) return json({ token_endpoint: 'https://in.test/token' });
    asked.push(new URLSearchParams(String(init?.body)));
    return answer();
  });
  signIns = new SignIns(
    dir,
    fetchUrl,
    (ended) => changes.push(ended),
    () => putBack++
  );
  signIns.start();
});
afterEach(() => {
  signIns.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

const engineForgets = () => {
  fs.writeFileSync(file('secrets.yaml'), 'OTHER_KEY: abc\n');
  return signIns.look();
};

describe('sign-ins of connected tools', () => {
  it('puts a sign-in back when the service was only away', async () => {
    answer = () => json({ error: 'temporarily_unavailable' }, 503);
    await engineForgets();
    expect(secrets()).toBe(`OTHER_KEY: abc\n${BLOCK}`);
    expect(putBack).toBe(1);
    expect(signIns.ended()).toEqual([]);
  });

  it('puts it back when there is no internet', async () => {
    answer = () => Promise.reject(new Error('offline'));
    await engineForgets();
    expect(secrets()).toContain('refresh_token: r1');
  });

  it('keeps the new keys when the service answers again', async () => {
    answer = () => json({ access_token: 'new', refresh_token: 'r2', expires_in: 60 });
    await engineForgets();
    expect(Object.fromEntries(asked[0])).toEqual({
      grant_type: 'refresh_token',
      refresh_token: 'r1',
      client_id: 'c1',
      resource: 'https://tool.test/mcp',
    });
    expect(secrets()).toContain('access_token: "new"');
    expect(secrets()).toContain('refresh_token: "r2"');
    expect(secrets()).toContain('expires_in: 60');
    expect(secrets()).not.toContain('token_received_at: 1\n');
  });

  it('asks for a new sign-in when this one is over, until there is one', async () => {
    answer = () => json({ error: 'invalid_grant' }, 400);
    await engineForgets();
    expect(changes).toEqual([['My Tool']]);
    expect(secrets()).not.toContain('oauth_creds');
    fs.writeFileSync(file('secrets.yaml'), BLOCK);
    await signIns.look();
    expect(changes.at(-1)).toEqual([]);
  });

  it('leaves a connection alone that the user removed', async () => {
    fs.writeFileSync(file('config.yaml'), CONFIG.slice(0, CONFIG.indexOf('  mytool')));
    await engineForgets();
    expect(asked).toEqual([]);
    expect(secrets()).toBe('OTHER_KEY: abc\n');
  });

  it('hands out the key as it is while it works', async () => {
    fs.writeFileSync(file('secrets.yaml'), BLOCK.replace('  expires_in: 3600\n', ''));
    expect(await signIns.keyOf('My Tool')).toBe('old');
    expect(await signIns.keyOf('Other')).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('renews a key that has ended only once, and tells the engine', async () => {
    answer = () => json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600 });
    const keys = await Promise.all([signIns.keyOf('My Tool'), signIns.keyOf('My Tool')]);
    expect(keys).toEqual(['new', 'new']);
    expect(asked).toHaveLength(1);
    expect(putBack).toBe(1);
    expect(secrets()).toContain('OTHER_KEY: abc\n');
    expect(secrets().match(/oauth_creds_/g)).toHaveLength(1);
    expect(await signIns.keyOf('My Tool')).toBe('new');
    expect(await signIns.keyOf('My Tool', 'new')).toBe('new');
    expect(asked).toHaveLength(2);
  });

  it('asks for a new sign-in when a key can’t be renewed any more', async () => {
    answer = () => json({ error: 'invalid_grant' }, 400);
    expect(await signIns.keyOf('My Tool')).toBeUndefined();
    await signIns.look();
    expect(signIns.ended()).toEqual(['My Tool']);
    expect(secrets()).toBe('OTHER_KEY: abc\n');
  });

  it('reads names that need quotes', () => {
    const entries = entriesOf(`'oauth_creds_It''s: mine':\n  a: b\nB: |-\n  x: y\nC:\n- 1\n`);
    expect([...entries.keys()]).toEqual(["oauth_creds_It's: mine", 'B', 'C']);
  });
});
