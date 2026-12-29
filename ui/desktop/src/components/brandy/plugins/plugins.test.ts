import { describe, expect, it, vi } from 'vitest';
import { connectionLogo } from '../ToolLogo';
import { toolNamed } from '../tools/connect';
import { readPlugin } from './draftPlugin';
import { secondAccount } from './SecondAccount';

vi.mock('../askOnce', () => ({ askForText: vi.fn() }));

describe('a plugin that Brandy writes', () => {
  it('becomes one file for each skill', () => {
    const plugin = readPlugin(`PLUGIN: Launch kit
ABOUT: Everything for a launch.
=== SKILL ===
NAME: Launch post
WHEN: Use when the user says "we launch".
STEPS:
1. Ask what is new.
2. Write one post.
=== SKILL ===
NAME: Launch email
WHEN: Use when customers should hear about it.
STEPS:
1. Write the subject line.`);
    expect(plugin.name).toBe('Launch kit');
    expect(plugin.description).toBe('Everything for a launch.');
    expect(plugin.files.map((file) => file.path)).toEqual([
      'skills/launch-post/SKILL.md',
      'skills/launch-email/SKILL.md',
    ]);
    expect(plugin.files[0].text).toContain('name: launch-post');
    expect(plugin.files[0].text).toContain('2. Write one post.');
  });

  it('says so when the answer has no skill in it', () => {
    expect(() => readPlugin('Sure, here is an idea.')).toThrow('did not answer');
  });
});

describe('a second account', () => {
  const notion = toolNamed('Notion')!;
  it('has a name of its own and keeps the logo', () => {
    const second = secondAccount(notion, ' Moss ');
    expect(second.name).toBe('Notion (Moss)');
    expect(second.logo).toBeTruthy();
    expect(
      connectionLogo({
        type: 'streamable_http',
        name: second.name,
        description: '',
        uri: notion.url,
      })
    ).toBe(second.logo);
  });
});
