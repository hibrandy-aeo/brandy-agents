import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftFromWords, draftSkill, readDraft, tipsFor } from './draftSkill';
import { listSkills, OURS, skillWords } from './skills';
import { skillTitle } from './title';

const askForText = vi.hoisted(() => vi.fn());
vi.mock('../askOnce', () => ({ askForText }));
const listSkillSources = vi.hoisted(() => vi.fn());
vi.mock('../../../acp/sources', () => ({ listSkillSources }));
vi.mock('../../../acp/acpConnection', () => ({ getAcpClient: vi.fn() }));
vi.mock('../../../utils/workingDir', () => ({ getInitialWorkingDir: () => '/work' }));

const ANSWER =
  'NAME: Friday report\nWHEN: Use when I ask for my Friday report.\nSTEPS:\n1. Read the files.\n2. Write five lines.';

afterEach(() => vi.resetAllMocks());

describe('the skills that come with the app', () => {
  it('lists every one of them, and none that is not there', () => {
    const seeds = fs
      .readdirSync(path.join(__dirname, '../../../../../../brandy/seed/skills'))
      .filter((name) => name !== 'goose-doc-guide');
    expect(OURS.flatMap(({ skills }) => Object.keys(skills)).sort()).toEqual(seeds.sort());
  });

  it('tells the user’s own skills from ours, a plugin’s and another app’s', async () => {
    window.appConfig = { get: () => 'C:\\Data' } as unknown as typeof window.appConfig;
    Object.assign(window.electron, {
      brandy: { skills: { others: async () => ({ deploy: false, 'brand-voice': true }) } },
    });
    const source = (name: string, file: string) => ({
      name,
      path: file,
      description: 'Use when asked.',
      content: 'x',
      type: 'skill',
    });
    listSkillSources.mockResolvedValue([
      source('seo-audit', '\\\\?\\C:\\Data\\config\\skills\\seo-audit\\SKILL.md'),
      source('friday-report', 'C:\\Data\\config\\skills\\friday-report\\SKILL.md'),
      source('copy', 'C:\\Data\\.agents\\plugins\\writers\\skills\\copy\\SKILL.md'),
      source('job', 'C:\\Work\\.agents\\skills\\job\\SKILL.md'),
      source('deploy', 'C:\\Users\\me\\.agents\\skills\\deploy\\SKILL.md'),
      source('brand-voice', 'C:\\Users\\me\\.claude\\skills\\brand-voice\\SKILL.md'),
      source('goose-doc-guide', 'C:\\Data\\config\\skills\\goose-doc-guide\\SKILL.md'),
    ]);
    const skills = await listSkills();
    expect(skills.map(({ origin, plugin }) => [origin, plugin])).toEqual([
      ['ours', undefined],
      ['mine', undefined],
      ['plugin', 'writers'],
      ['found', undefined],
      ['other', undefined],
      ['other', undefined],
    ]);
    expect(skills.slice(-2).map(({ wanted }) => wanted)).toEqual([false, true]);
    expect(skillWords(skills[0])).toContain('Google');
    expect(skillWords(skills[1])).toBe('Use when asked.');
    expect(skillTitle('seo-audit')).toBe('SEO audit');
  });
});

describe('writing a skill', () => {
  it('reads the answer, also when a small model decorates it', () => {
    const plain = readDraft(ANSWER);
    expect(plain).toEqual({
      name: 'Friday report',
      description: 'Use when I ask for my Friday report.',
      instructions: '1. Read the files.\n2. Write five lines.',
    });
    expect(
      readDraft(
        '```\n**NAME:** Friday report\n**WHEN:** Use when I ask for my Friday report.\n## STEPS:\n1. Read the files.\n2. Write five lines.\n```'
      )
    ).toEqual(plain);
    expect(() => readDraft('Sure! Here is a skill.')).toThrow('as asked');
  });

  it('starts from the user’s own words when the model cannot help', async () => {
    askForText.mockRejectedValue(new Error('no model'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { draft, byModel } = await draftSkill('Write my Friday report. Five lines only.');
    expect(byModel).toBe(false);
    expect(draft.name).toBe('Write my Friday report');
    expect(draft.instructions).toBe('1. Write my Friday report.\n2. Five lines only.');
    expect(draftFromWords('# Tone\n- Short words\n- No jokes').instructions).toBe(
      '# Tone\n- Short words\n- No jokes'
    );
  });

  it('keeps the skill as it was when a change fails', async () => {
    askForText.mockRejectedValue(new Error('no model'));
    await expect(draftSkill('Make it shorter', readDraft(ANSWER))).rejects.toThrow('no model');
    askForText.mockResolvedValue(ANSWER);
    await draftSkill('Make it shorter', readDraft(ANSWER));
    expect(askForText.mock.lastCall?.[1]).toContain('What has to change:');
  });

  it('points out what makes agents miss a skill', () => {
    expect(tipsFor(readDraft(ANSWER))[0]).toContain('good result');
    const vague = { name: 'x', description: 'Friday report', instructions: 'a '.repeat(60) };
    expect(tipsFor(vague)[0]).toContain('Use when');
    expect(tipsFor({ name: '', description: '', instructions: '' })).toEqual([]);
  });
});
