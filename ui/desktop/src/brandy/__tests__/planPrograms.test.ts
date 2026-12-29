import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PlanStates } from '../api';
import { PlanPrograms } from '../planPrograms';

let dir: string;
let seen: PlanStates[];

/** Signs in after a moment in the way its maker's program does. */
const program = `#!/bin/sh
case "$*" in
  login) echo "Visit https://example.com/sign-in to go on"; sleep 0.1; [ -n "$XAI_API_KEY" ] && exit 1; echo x > "$GROK_HOME/auth.json" ;;
  acp*) read -r line; echo '{"jsonrpc":"2.0","id":1,"result":{}}'; read -r line; case "$line" in *oauth-personal*) echo '{"jsonrpc":"2.0","id":2,"result":{}}' ;; esac; sleep 5 ;;
  logout) rm -f "$GROK_HOME/auth.json" ;;
esac
`;

function make(digest?: string) {
  const bytes = gzipSync(program);
  const one = (extra: object) => ({
    version: '2',
    downloads: {
      [`${process.platform}-${process.arch}`]: {
        url: 'https://example.com/program',
        hash: 'sha256' as const,
        digest: digest ?? createHash('sha256').update(bytes).digest('hex'),
      },
    },
    unpack: () => Buffer.from(program),
    env: (home: string) => ({ GROK_HOME: home }),
    signOut: () => ['logout'],
    ...extra,
  });
  return new PlanPrograms(
    dir,
    async () => ({ PATH: '/usr/bin:/bin', XAI_API_KEY: 'charged by the word' }),
    async () => new Response(bytes, { headers: { 'content-length': String(bytes.length) } }),
    (states) => seen.push(states),
    {
      grok: one({ signIn: { args: () => ['login'] }, proof: 'auth.json' }) as never,
      gemini: one({ signIn: { args: () => ['acp'], method: 'oauth-personal' } }) as never,
    }
  );
}

describe('the programs of other plans', () => {
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'plans-'));
    seen = [];
  });

  it('gets the program, opens its sign-in and tells where it is', async () => {
    const plans = make();
    expect(plans.states().grok.step).toBe('absent');
    expect(await plans.of('grok').connect()).toMatchObject({ step: 'in', doing: null, page: '' });
    expect(seen.some(({ grok }) => grok.page === 'https://example.com/sign-in')).toBe(true);
    const { file } = JSON.parse(readFileSync(path.join(dir, 'brandy/plans/grok.json'), 'utf8'));
    expect(readFileSync(file, 'utf8')).toBe(program);

    await plans.of('grok').signOut();
    expect(plans.states().grok.step).toBe('out');
    expect(existsSync(path.join(dir, 'brandy/plans/grok/auth.json'))).toBe(false);
  });

  it('signs in through the protocol where the program has no other way', async () => {
    expect(await make().of('gemini').connect()).toMatchObject({ step: 'in', problem: null });
  });

  it('runs nothing that is not exactly the program we tested', async () => {
    const plans = make('0');
    expect(await plans.of('grok').connect()).toMatchObject({
      step: 'absent',
      problem: 'wrong-program',
    });
  });

  it('stops when the user cancels', async () => {
    const plans = make();
    const going = plans.of('grok').connect();
    await expect.poll(() => plans.states().grok.page).not.toBe('');
    plans.of('grok').cancel();
    expect(await going).toMatchObject({ step: 'out', doing: null, problem: null });
  });
});
