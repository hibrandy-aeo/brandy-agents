import fs, { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ClaudeState } from '../api';
import { ClaudeCode } from '../claudeCode';

let home: string;
let config: string;
let seen: ClaudeState[];

const bin = () => path.join(home, '.local', 'bin', 'claude');

/** Stands in for the real program: it signs in after a moment and remembers that. */
const program = (
  version: string,
  login = `echo '{"loggedIn":true}' >/dev/null; touch "$HOME/in"`
) => `#!/bin/sh
case "$*" in
  update) echo update >> "$HOME/ran"; [ -f "$HOME/newer" ] && cp "$HOME/newer" "$0" ;;
  --version) echo "${version} (Claude Code)" ;;
  "auth status --json") [ -f "$HOME/in" ] && echo '{"loggedIn":true,"email":"a@example.com","subscriptionType":"max"}' || { echo '{"loggedIn":false}'; exit 1; } ;;
  "auth login --claudeai") echo "If the browser didn't open, visit: https://claude.ai/oauth/authorize?x=1"; sleep 0.2; ${login} ;;
esac
`;

function put(text: string, file = bin()) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  chmodSync(file, 0o755);
}

const make = (install = 'exit 1', part = 'exit 0') =>
  new ClaudeCode(
    config,
    home,
    async () => ({ HOME: home, PATH: '/usr/bin:/bin' }),
    (state) => seen.push(state),
    { file: '/bin/sh', args: ['-c', part] },
    { file: '/bin/sh', args: ['-c', install] }
  );

describe('Claude Code', () => {
  beforeEach(() => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'claude-code-'));
    [home, config] = ['home', 'config'].map((name) => path.join(root, name));
    mkdirSync(home);
    seen = [];
  });

  it('uses the sign-in that is already there', async () => {
    put(program('2.1.334'));
    writeFileSync(path.join(home, 'in'), '');
    const claude = make();
    expect(await claude.look()).toMatchObject({ step: 'in', email: 'a@example.com', plan: 'max' });
    expect(readFileSync(claude.programFile, 'utf8')).toBe(bin());
    expect(make().state().step).toBe('in');
  });

  it('opens the sign-in and shows its address', async () => {
    put(program('2.1.334'));
    const claude = make();
    expect((await claude.look()).step).toBe('out');
    expect(await claude.connect()).toMatchObject({
      step: 'in',
      doing: null,
      page: '',
      problem: null,
    });
    expect(seen.some(({ page }) => page === 'https://claude.ai/oauth/authorize?x=1')).toBe(true);
  });

  it('installs it when it is not there', async () => {
    put(program('2.1.340'), path.join(home, 'download'));
    const claude = make(
      `mkdir -p "$HOME/.local/bin" && cp "$HOME/download" "$HOME/.local/bin/claude"`
    );
    expect((await claude.look()).step).toBe('absent');
    expect((await claude.connect()).step).toBe('in');
    expect(seen.map(({ doing }) => doing)).toContain('installing');
  });

  it('replaces one that is too old', async () => {
    put(program('2.1.300'));
    put(program('2.1.340'), path.join(home, 'download'));
    const claude = make(`cp "$HOME/download" "$HOME/.local/bin/claude"`);
    expect((await claude.connect()).step).toBe('in');
  });

  describe('staying up to date', () => {
    const ran = () => fs.existsSync(path.join(home, 'ran'));
    const install = 'touch "$HOME/installed"';
    beforeEach(() => {
      put(program('2.1.334'));
      writeFileSync(path.join(home, 'in'), '');
    });

    it('asks Claude Code to update itself, and stays signed in', async () => {
      put(program('2.1.360'), path.join(home, 'newer'));
      const claude = make(install);
      await claude.look();
      await claude.refresh();
      expect(readFileSync(bin(), 'utf8')).toContain('2.1.360');
      expect(claude.state().step).toBe('in');
      expect(fs.existsSync(path.join(home, 'installed'))).toBe(false);
    });

    it('gets the new one from Anthropic when the old one could not update itself', async () => {
      const claude = make(install);
      await claude.look();
      await claude.refresh();
      expect(fs.existsSync(path.join(home, 'installed'))).toBe(true);
      expect(claude.state().step).toBe('in');
    });

    it('leaves it alone before it is connected, and when the user turned updates off', async () => {
      await make(install).refresh();
      put('{"env":{"DISABLE_AUTOUPDATER":"1"}}', path.join(home, '.claude', 'settings.json'));
      const claude = make(install);
      await claude.look();
      await claude.refresh();
      expect(ran()).toBe(false);
    });
  });

  it('says when it could not be installed', async () => {
    const state = await make().connect();
    expect(state).toMatchObject({ step: 'out', doing: null, problem: 'not-installed' });
  });

  it('says when the sign-in was not finished', async () => {
    put(program('2.1.334', 'exit 1'));
    expect(await make().connect()).toMatchObject({ problem: 'not-signed-in', page: '' });
  });

  it('says when the part for the agents could not be downloaded', async () => {
    put(program('2.1.334'));
    expect(await make('exit 1', 'exit 1').connect()).toMatchObject({
      step: 'out',
      doing: null,
      problem: 'no-part',
    });
  });

  it('stops waiting when it is cancelled', async () => {
    put(program('2.1.334', 'sleep 20'));
    const claude = make();
    const done = claude.connect();
    while (!claude.state().page) await new Promise((resolve) => setTimeout(resolve, 20));
    claude.cancel();
    expect(claude.state()).toMatchObject({ doing: null, page: '', problem: null });
    await done;
  });
});
