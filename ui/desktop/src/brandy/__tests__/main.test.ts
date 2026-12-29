import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GUARDRAILS, type Brand, type BrandStore } from '../api';
import { Asks } from '../asks';
import { brandText } from '../brandText';
import { makeBackup, restoreBackup } from '../backup';
import {
  addFiles,
  assertInFolders,
  brandFolders,
  listFiles,
  makeFolder,
  opensSafely,
  readFile,
  rememberGiven,
} from '../files';
import { ModelStorageManager } from '../modelStorage';
import { findPlugins, parseGitHub, Plugins } from '../plugins';
import { readEntry } from '../registry';
import { applyRules, guardrailText, withBrandBlock } from '../rules';
import { readStore, writeStore } from '../store';

let root: string;
const write = (name: string, text: string) => {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
const read = (name: string) => fs.readFileSync(path.join(root, name), 'utf8');

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-main-')));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const brand = (over: Partial<Brand> = {}): Brand => ({
  id: 'b1',
  name: 'Acme',
  dir: path.join(root, 'acme'),
  website: 'https://acme.test',
  about: 'Sells {{anvils}}',
  audience: '',
  voice: '',
  facts: '',
  createdAt: '2026-01-01',
  ...over,
});

describe('what agents read', () => {
  it('writes the rules, instructions and brand where the engine looks', () => {
    fs.mkdirSync(path.join(root, 'acme'));
    write('acme/.goosehints', 'My own note.');
    writeStore(path.join(root, 'config'), 'instructions', {
      text: 'Use British spelling. {% if %}',
    });
    writeStore(path.join(root, 'config'), 'guardrails', { bannedWords: ['guaranteed'] });
    writeStore(path.join(root, 'config'), 'brands', { current: 'b1', brands: [brand()] });

    applyRules(path.join(root, 'config'));
    applyRules(path.join(root, 'config'));

    const hints = read('config/.goosehints');
    expect(hints).toContain('British spelling');
    expect(hints).toContain('"guaranteed"');
    expect(hints).not.toContain('{%');
    const notes = read('acme/.goosehints');
    expect(notes.match(/# The brand/g)).toHaveLength(1);
    expect(notes).toContain('My own note.');
    expect(notes).not.toContain('{{');
  });

  it('keeps instructions that were written by hand in 0.2', () => {
    write('config/.goosehints', 'Never use emojis.');
    applyRules(path.join(root, 'config'));
    expect(readStore(path.join(root, 'config'), 'instructions')).toEqual({
      text: 'Never use emojis.',
    });
    expect(read('config/.goosehints')).toContain('Never use emojis.');
  });

  it('says nothing when guardrails are off or a brand is empty', () => {
    expect(guardrailText({ ...DEFAULT_GUARDRAILS, on: false })).toBe('');
    expect(brandText(brand({ website: '', about: '' }))).toBe('');
    expect(withBrandBlock(withBrandBlock('Note', 'Brand'), '')).toBe('Note\n');
  });
});

describe('asks', () => {
  it('lists waiting questions, drops old ones and answers only what is asked', () => {
    const asks = new Asks(root);
    const ask = (id: string, until: number) =>
      write(`brandy/asks/${id}.json`, JSON.stringify({ id, at: '2026', until, kind: 'send' }));
    ask('one', Date.now() + 60_000);
    ask('old', Date.now() - 1);
    expect(asks.list().map(({ id }) => id)).toEqual(['one']);
    asks.answer('../evil', true);
    asks.answer('other', true);
    asks.answer('one', false);
    expect(fs.readdirSync(path.join(root, 'brandy/asks'))).toEqual(['one.answer']);
    expect(read('brandy/asks/one.answer')).toBe('deny');
  });

  it('takes back what a stopped chat asked, and leaves the others their question', () => {
    const asks = new Asks(root);
    const ask = (id: string, sessionId: string) =>
      write(
        `brandy/asks/${id}.json`,
        JSON.stringify({
          id,
          sessionId,
          at: '2026',
          until: Date.now() + 60_000,
          kind: 'site',
          input: { site: 'example.com' },
        })
      );
    ask('stopped', 'one');
    ask('waiting', 'two');
    asks.drop('one');
    expect(read('brandy/asks/stopped.answer')).toBe('deny');
    expect(asks.list().map(({ id }) => id)).toEqual(['waiting']);
  });

  it('takes one answer for a site for every agent that asks about it', () => {
    const asks = new Asks(root);
    const ask = (id: string, kind: string, input: Record<string, string>) =>
      write(
        `brandy/asks/${id}.json`,
        JSON.stringify({ id, at: '2026', until: Date.now() + 60_000, kind, input })
      );
    ask('first', 'site', { site: 'example.com' });
    ask('second', 'site', { site: 'example.com' });
    ask('elsewhere', 'site', { site: 'example.org' });
    ask('post', 'publish', { site: 'example.com' });
    asks.answer('first', true);
    expect(read('brandy/asks/first.answer')).toBe('allow');
    expect(read('brandy/asks/second.answer')).toBe('allow');
    expect(
      asks
        .list()
        .map(({ id }) => id)
        .sort()
    ).toEqual(['elsewhere', 'post']);
    ask('again', 'publish', { site: 'example.com' });
    asks.answer('post', true);
    expect(
      asks
        .list()
        .map(({ id }) => id)
        .sort()
    ).toEqual(['again', 'elsewhere']);
  });
});

describe('files', () => {
  it('lists files newest first and never leaves the brand folder', () => {
    write('acme/posts/a.md', 'A');
    write('acme/.hidden', 'x');
    write('acme/node_modules/x.js', 'x');
    const secret = write('secret.txt', 's');
    fs.symlinkSync(secret, path.join(root, 'acme/link.txt'));
    const folders = [{ id: 'b1', dir: path.join(root, 'acme') }];
    const { files, folders: inside } = listFiles(folders);
    expect(files.map(({ name, parent }) => [name, path.basename(parent)])).toEqual([
      ['a.md', 'posts'],
    ]);
    expect(inside.map(({ name }) => name)).toEqual(['posts']);
    expect(readFile(assertInFolders(path.join(root, 'acme/posts/a.md'), folders))).toEqual({
      kind: 'text',
      text: 'A',
    });
    expect(() => assertInFolders(secret, folders)).toThrow('outside');
    expect(() => assertInFolders(path.join(root, 'acme/link.txt'), folders)).toThrow('outside');
    expect(opensSafely('a.pdf')).toBe(true);
    expect(opensSafely('a.exe')).toBe(false);
  });

  it('remembers what was attached last, once each', () => {
    rememberGiven(root, ['/a/one.pdf', '/a/two.pdf']);
    rememberGiven(root, ['/a/three.pdf', '/a/one.pdf']);
    const known = JSON.parse(read('brandy/given.json')) as string[];
    expect(known.map((file) => path.basename(file))).toEqual(['three.pdf', 'one.pdf', 'two.pdf']);
  });

  it('shows linked folders as folders of the brand, also when they are away', () => {
    write('acme/plan.md', 'A');
    write('elsewhere/photos/one.png', 'x');
    const linked = path.join(root, 'elsewhere/photos');
    const gone = path.join(root, 'usb/photos');
    const store = { brands: [brand({ dir: path.join(root, 'acme'), folders: [linked, gone] })] };
    const roots = brandFolders(store as BrandStore, root);
    const { files, folders } = listFiles(roots);
    expect(folders.map(({ path: at, linked: is, away }) => [at, is, away])).toEqual([
      [linked, true, false],
      [gone, true, true],
    ]);
    expect(files.map(({ parent }) => parent).sort()).toEqual([path.join(root, 'acme'), linked]);
    expect(assertInFolders(path.join(linked, 'one.png'), roots)).toBeTruthy();
  });

  it('copies files in without replacing any', async () => {
    write('acme/plan.md', 'mine');
    const from = write('desk/plan.md', 'new');
    const dir = path.join(root, 'acme');
    expect(await addFiles(dir, [from])).toEqual([path.join(dir, 'plan 2.md')]);
    expect(await makeFolder(dir, 'Posts')).toBe(path.join(dir, 'Posts'));
    expect(read('acme/plan.md')).toBe('mine');
  });
});

describe('plugins', () => {
  const plugin = () => {
    write(
      'src/.claude-plugin/plugin.json',
      JSON.stringify({ name: 'Ad Tools', version: '2.0.0', description: 'Ads' })
    );
    write(
      'src/skills/plan/SKILL.md',
      '---\nname: plan\ndescription: >\n  Plans\n  ads\n---\nDo it'
    );
    write('src/commands/check.md', '---\ndescription: Checks ads\n---\nCheck $ARGUMENTS');
    write('src/agents/ad-buyer.md', '---\nname: ad-buyer\ndescription: Buys\n---\nYou buy ads.');
    write('src/hooks/hooks.json', '{}');
    write(
      'src/.mcp.json',
      JSON.stringify({
        mcpServers: {
          web: { type: 'http', url: 'https://x.test/mcp' },
          local: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/s.js'] },
        },
      })
    );
  };

  it('takes over skills, commands and agents, hands back connections and drops hooks', async () => {
    plugin();
    const plugins = new Plugins(root, path.join(root, 'config'), () => {
      throw new Error('no network');
    });
    const { stage, plugins: found } = await plugins.inspect(path.join(root, 'src'));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: 'Ad Tools', hasHooks: true });
    expect(found[0].skills[0].description).toBe('Plans ads');

    const servers = plugins.install(stage, [found[0].id]);
    const home = path.join(root, '.agents/plugins/ad-tools');
    expect(servers.map(({ name }) => name)).toEqual(['web', 'local']);
    expect(servers[1].args).toEqual([path.join(home, 'files') + '/s.js']);
    expect(fs.readdirSync(path.join(home, 'skills')).sort()).toEqual(['check', 'plan']);
    expect(fs.existsSync(path.join(home, 'files/hooks'))).toBe(false);
    expect(fs.existsSync(path.join(home, 'hooks'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'config/agents/ad-buyer.md'))).toBe(true);
    expect(plugins.list()[0].agents).toEqual(['Ad buyer']);
    expect(plugins.list()[0].servers).toEqual(servers);
    expect(fs.existsSync(path.join(root, 'plugin-downloads'))).toBe(false);

    plugins.remove('ad-tools');
    expect(plugins.list()).toEqual([]);
    expect(fs.existsSync(path.join(root, 'config/agents/ad-buyer.md'))).toBe(false);
  });

  it('reads marketplaces where one folder holds several plugins', () => {
    write('src/skills/a/SKILL.md', 'A');
    write('src/skills/b/SKILL.md', 'B');
    write(
      'src/.claude-plugin/marketplace.json',
      JSON.stringify({
        plugins: [
          { name: 'one', source: './', skills: ['./skills/a'] },
          { name: 'two', source: './', skills: ['./skills/b', '../../etc'] },
        ],
      })
    );
    expect(findPlugins(path.join(root, 'src')).map((p) => [p.name, p.skillPaths])).toEqual([
      ['one', ['skills/a']],
      ['two', ['skills/b']],
    ]);
  });

  it('understands GitHub addresses', () => {
    expect(parseGitHub('https://github.com/a/b.git')).toEqual({
      repo: 'a/b',
      ref: 'HEAD',
      folder: '',
    });
    expect(parseGitHub('github.com/a/b')?.repo).toBe('a/b');
    expect(parseGitHub('https://example.com/a/b')).toBeNull();
    expect(parseGitHub('a/b')).toEqual({ repo: 'a/b', ref: 'HEAD', folder: '' });
    expect(parseGitHub('https://github.com/a/b/tree/main/x/y/')).toEqual({
      repo: 'a/b',
      ref: 'main',
      folder: 'x/y',
    });
  });
});

describe('the public list of servers', () => {
  it('turns entries into something the app can add', () => {
    expect(
      readEntry({
        name: 'io.github.jo/tool',
        remotes: [{ type: 'streamable-http', url: 'https://t.test/mcp' }],
      })
    ).toMatchObject({ publisher: 'jo on GitHub', type: 'http', url: 'https://t.test/mcp' });
    expect(
      readEntry({
        name: 'com.acme/tool',
        packages: [
          {
            registryType: 'npm',
            identifier: '@acme/mcp',
            version: '1.0.0',
            transport: { type: 'stdio' },
            environmentVariables: [{ name: 'KEY', isSecret: true, isRequired: true }],
          },
        ],
      })
    ).toMatchObject({
      publisher: 'acme.com',
      command: 'npx',
      args: ['-y', '@acme/mcp@1.0.0'],
      inputs: [{ name: 'KEY', secret: true, required: true }],
    });
    expect(
      readEntry({ name: 'a/b', remotes: [{ type: 'sse', url: 'https://t.test' }] })
    ).toBeNull();
  });
});

describe('backup', () => {
  it('restores what the user made and ignores anything else in the file', () => {
    const from = path.join(root, 'from');
    const here = path.join(root, 'here');
    fs.mkdirSync(here);
    writeStore(from, 'brands', {
      current: 'b',
      brands: [
        { id: 'a', name: 'Fernleaf Tea', dir: 'C:\\Users\\someone\\Brandy Agents' },
        { id: 'b', name: 'Harbour: Bikes', dir: '/not/on/this/computer' },
        { id: 'c', name: 'Corner Books', dir: here },
      ],
    });
    writeStore(from, 'automations', [{ id: 'a' }]);
    write('from/agents/mine.md', 'Mine');
    write('from/config.yaml', 'secret');
    const home = path.join(root, 'home');
    const result = restoreBackup(path.join(root, 'to'), makeBackup(from), home);
    expect(result).toEqual({ restored: 2, automations: [{ id: 'a' }] });
    expect(read('to/agents/mine.md')).toBe('Mine');
    const { brands } = readStore(path.join(root, 'to'), 'brands') as BrandStore;
    expect(brands.map(({ dir }) => dir)).toEqual([home, path.join(home, 'Harbour Bikes'), here]);
    expect(fs.existsSync(path.join(home, 'Harbour Bikes'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'to/config.yaml'))).toBe(false);
    expect(() => restoreBackup(root, Buffer.from('nope'), home)).toThrow(
      'not a Brandy Agents backup'
    );
  });
});

describe('model storage', () => {
  it('moves models to another folder behind the same link', async () => {
    const storage = new ModelStorageManager(
      path.join(root, 'data'),
      path.join(root, 'data/config')
    );
    storage.use(path.join(root, 'old'));
    const engine = storage.engineDir();
    write('old/models--a--b/blobs/123', 'model bytes');
    write('old/models--a--b/blobs/9.incomplete', 'half');
    fs.mkdirSync(path.join(root, 'old/models--a--b/snapshots/r'), { recursive: true });
    fs.symlinkSync('../../blobs/123', path.join(root, 'old/models--a--b/snapshots/r/m.gguf'));
    write('old/keep.txt', 'not a model');

    expect((await storage.state()).unfinished).toBe(4);
    const result = await storage.move(path.join(root, 'new'), ['a/b'], () => {}, {
      cancelled: false,
    });
    expect(result).toEqual({ restart: false, leftBehind: [] });
    expect(fs.readFileSync(path.join(engine, 'models--a--b/snapshots/r/m.gguf'), 'utf8')).toBe(
      'model bytes'
    );
    expect(fs.readdirSync(path.join(root, 'old'))).toEqual(['keep.txt']);
    expect(storage.currentDir()).toBe(path.join(root, 'new'));
  });

  it('leaves everything where it was when a move is stopped', async () => {
    const storage = new ModelStorageManager(
      path.join(root, 'data'),
      path.join(root, 'data/config')
    );
    storage.use(path.join(root, 'old'));
    write('old/models--a--b/blobs/123', 'model bytes');
    await expect(
      storage.move(path.join(root, 'new'), ['a/b'], () => {}, { cancelled: true })
    ).rejects.toThrow('CANCELLED');
    expect(read('old/models--a--b/blobs/123')).toBe('model bytes');
    expect(storage.currentDir()).toBe(path.join(root, 'old'));
  });

  it('clears unfinished downloads only', () => {
    const storage = new ModelStorageManager(
      path.join(root, 'data'),
      path.join(root, 'data/config')
    );
    storage.use(path.join(root, 'old'));
    write('old/models--a--b/blobs/1.incomplete', 'half');
    write('old/models--c--d/blobs/2', 'whole');
    expect(storage.clearUnfinished()).toBe(4);
    expect(fs.readdirSync(path.join(root, 'old'))).toEqual(['models--c--d']);
  });
});
