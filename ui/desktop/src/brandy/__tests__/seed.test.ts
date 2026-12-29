import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { builtIn, restore, seedConfig } from '../seed';
import { createSource, slugify } from '../sources';

let root: string;
let seed: string;
let config: string;
const write = (base: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(base, file)), { recursive: true });
  fs.writeFileSync(path.join(base, file), text);
};
const read = (file: string) => fs.readFileSync(path.join(config, file), 'utf8');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-'));
  seed = path.join(root, 'seed');
  config = path.join(root, 'config');
  write(seed, 'config.yaml', 'v1');
  write(seed, 'agents/seo.md', 'seo v1');
  write(seed, 'skills/a/SKILL.md', 'a v1');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('seedConfig', () => {
  it('writes everything on the first run and nothing on the second', () => {
    expect(seedConfig(seed, config).sort()).toEqual([
      'agents/seo.md',
      'config.yaml',
      'skills/a/SKILL.md',
    ]);
    expect(seedConfig(seed, config)).toEqual([]);
  });

  it('updates untouched files and keeps edited, deleted and settings files', () => {
    write(seed, 'agents/ads.md', 'ads v1');
    seedConfig(seed, config);
    write(config, 'agents/seo.md', 'my own version');
    fs.rmSync(path.join(config, 'agents/ads.md'));
    write(seed, 'config.yaml', 'v2');
    write(seed, 'agents/seo.md', 'seo v2');
    write(seed, 'agents/ads.md', 'ads v2');
    write(seed, 'skills/a/SKILL.md', 'a v2');

    expect(seedConfig(seed, config)).toEqual(['skills/a/SKILL.md']);
    expect(read('config.yaml')).toBe('v1');
    expect(read('agents/seo.md')).toBe('my own version');
    expect(read('skills/a/SKILL.md')).toBe('a v2');
    expect(fs.existsSync(path.join(config, 'agents/ads.md'))).toBe(false);
  });

  it('lets agents save to the new memory without asking, after an update', () => {
    write(
      config,
      'permission.yaml',
      'user:\n  always_allow:\n    - memory__retrieve_memories\n    - a\n'
    );
    seedConfig(seed, config);
    expect(read('permission.yaml')).toBe(
      'user:\n  always_allow:\n    - memory__remember\n    - memory__recall\n    - a\n'
    );
  });

  it('turns off what the app no longer brings, once', () => {
    const old =
      'extensions:\n  extensionmanager:\n    enabled: true\n    type: platform\n  apps:\n    enabled: true\n';
    write(config, 'config.yaml', old);
    seedConfig(seed, config);
    expect(read('config.yaml')).toBe(
      'extensions:\n  extensionmanager:\n    enabled: false\n    type: platform\n  apps:\n    enabled: true\n'
    );

    write(config, 'config.yaml', old);
    seedConfig(seed, config);
    expect(read('config.yaml')).toBe(old);
  });

  it('allows the tools of a new version once, and keeps what the user decided', () => {
    write(seed, 'permission.yaml', 'user:\n  always_allow:\n    - write\n    - edit\n    - look\n');
    const engine =
      'smart_approve:\n  always_allow:\n  - x\nuser:\n  always_allow:\n  - a\n  ask_before:\n  - edit\n  never_allow: []\n';
    write(config, 'permission.yaml', engine);
    seedConfig(seed, config);
    const next = engine.replace('  - a\n', '  - write\n  - look\n  - a\n');
    expect(read('permission.yaml')).toBe(next);

    write(config, 'permission.yaml', next.replace('  - look\n', ''));
    seedConfig(seed, config);
    expect(read('permission.yaml')).toBe(next.replace('  - look\n', ''));

    fs.rmSync(path.join(config, '.brandy-seed.json'));
    write(config, 'permission.yaml', 'user:\n  always_allow: []\n  ask_before: []\n');
    seedConfig(seed, config);
    expect(read('permission.yaml')).toBe(
      'user:\n  always_allow:\n  - write\n  - edit\n  - look\n  ask_before: []\n'
    );
  });

  it('does not overwrite a file that was there before', () => {
    write(config, 'agents/seo.md', 'mine');
    seedConfig(seed, config);
    expect(read('agents/seo.md')).toBe('mine');
  });
});

describe('built-in agents and skills', () => {
  it('knows which ones the user changed or deleted, and brings them back', () => {
    write(seed, 'skills/a/SKILL.md', '---\nname: a\n---\nv1');
    write(seed, 'skills/b/SKILL.md', '---\nname: b\n---\nv1');
    seedConfig(seed, config);
    write(config, 'skills/a/SKILL.md', 'mine');
    fs.rmSync(path.join(config, 'skills/b'), { recursive: true });
    expect(builtIn(seed, config, 'skills')).toEqual([
      { name: 'a', state: 'changed' },
      { name: 'b', state: 'missing' },
    ]);
    restore(seed, config, 'skills', ['b']);
    expect(read('skills/b/SKILL.md')).toContain('v1');
    expect(read('skills/a/SKILL.md')).toBe('mine');
  });
});

describe('createSource', () => {
  it('writes an agent whose header cannot break the file', () => {
    const name = createSource(config, {
      kind: 'agent',
      title: 'Newsletter: "Editor"',
      description: 'Writes ---\nthe newsletter',
      content: 'Steps',
    });
    expect(name).toBe('Newsletter: "Editor"');
    expect(read('agents/newsletter-editor.md')).toBe(
      '---\nname: "Newsletter: \\"Editor\\""\ndescription: "Writes - the newsletter"\n---\n\nSteps\n'
    );
  });

  it('keeps files inside the config folder and refuses duplicates', () => {
    const skill = { kind: 'skill' as const, title: '../../x', description: 'd', content: 'c' };
    expect(createSource(config, skill)).toBe('x');
    expect(fs.existsSync(path.join(config, 'skills/x/SKILL.md'))).toBe(true);
    expect(() => createSource(config, skill)).toThrow('already have');
    expect(() => createSource(config, { ...skill, title: '///' })).toThrow('letters');
  });

  it('makes short names', () => {
    expect(slugify('  Été & Co.  Report ')).toBe('ete-co-report');
  });
});
