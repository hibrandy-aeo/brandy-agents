import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Markets, readMarket } from '../markets';
import { Plugins } from '../plugins';

const SKILL = '---\nname: steep\ndescription: Use when tea is made.\n---\n\n1. Boil water.\n';
let root = '';
let plugins: Plugins;
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-'));
  plugins = new Plugins(path.join(root, 'data'), path.join(root, 'config'), async () => {
    throw new Error('No internet in tests.');
  });
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('a plugin from a file', () => {
  it('reads a zipped folder and tells a plugin from a skill', async () => {
    write('kit/.claude-plugin/plugin.json', '{"name":"tea-kit","author":{"name":"Jo"}}');
    write('kit/skills/steep/SKILL.md', SKILL);
    write('kit/commands/order.md', 'Order more tea.');
    write('kit/hooks/hooks.json', '{}');
    write('only/steep/SKILL.md', SKILL);
    execFileSync('zip', ['-qr', 'kit.plugin', 'kit'], { cwd: root });
    execFileSync('zip', ['-qr', '../skill.zip', '.'], { cwd: path.join(root, 'only') });

    expect(plugins.isPlugin(path.join(root, 'kit.plugin'))).toBe(true);
    expect(plugins.isPlugin(path.join(root, 'skill.zip'))).toBe(false);

    const { stage, plugins: found } = await plugins.inspect(path.join(root, 'kit.plugin'));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: 'tea-kit', author: 'Jo', hasHooks: true });
    plugins.install(stage, [found[0].id]);
    const [added] = plugins.list();
    expect(added.commands.map(({ name }) => name)).toEqual(['order']);
    expect(plugins.files('tea-kit').map((file) => file.path)).not.toContain('hooks/hooks.json');
  });
});

describe('a plugin written in the app', () => {
  const files = [{ path: 'skills/steep/SKILL.md', text: SKILL }];

  it('can be changed and renamed later', () => {
    plugins.save({ name: 'Tea kit', description: 'All about tea', files });
    expect(plugins.files('tea-kit').map((file) => file.path)).toContain('skills/steep/SKILL.md');
    const changed = plugins.save({ name: 'Tea house', description: 'Tea', files }, 'tea-kit');
    expect(changed).toMatchObject({ name: 'tea-house', version: '1.0.1', own: true });
    expect(plugins.list().map(({ name }) => name)).toEqual(['tea-house']);
  });

  it('does not take the place of another plugin or write outside its folder', () => {
    plugins.save({ name: 'tea', description: '', files });
    expect(() => plugins.save({ name: 'Tea', description: '', files })).toThrow(/already have/);
    expect(() =>
      plugins.save({ name: 'x', description: '', files: [{ path: '../x.md', text: '' }] })
    ).toThrow(/not a file name/);
    expect(() => plugins.save({ name: 'empty', description: '', files: [] })).toThrow(/one skill/);
  });
});

describe('a list of plugins on GitHub', () => {
  const list = JSON.stringify({
    name: 'tea-market',
    owner: { name: 'Jo' },
    plugins: [
      { name: 'here', source: './plugins/here', description: 'In this repository' },
      { name: 'there', source: { source: 'github', repo: 'kim/there' } },
      {
        name: 'deep',
        source: { source: 'git-subdir', url: 'https://github.com/kim/all', path: 'a/b' },
      },
      { name: 'npm', source: { source: 'npm', package: 'x' } },
    ],
  });

  it('says where each plugin comes from', () => {
    expect(readMarket(list, 'jo/tea').plugins.map(({ source, only }) => [source, only])).toEqual([
      ['jo/tea', 'here'],
      ['kim/there', undefined],
      ['https://github.com/kim/all/tree/HEAD/a/b', undefined],
    ]);
  });

  it('is kept once, and forgotten on request', async () => {
    const fetchUrl = vi.fn(async () => new Response(list));
    const markets = new Markets(path.join(root, 'config'), fetchUrl);
    await markets.add('jo/tea');
    await markets.add('https://github.com/jo/tea');
    expect(markets.list()).toHaveLength(1);
    markets.remove('jo/tea');
    expect(markets.list()).toEqual([]);
  });
});
