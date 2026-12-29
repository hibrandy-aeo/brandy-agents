import { askForText } from '../askOnce';
import { readDraft } from '../skills/draftSkill';
import type { Written } from './CreatePlugin';

const MAX_WORDS = 8000;
const MARK = '=== SKILL ===';

const prompt = (
  words: string
) => `Write a plugin for AI marketing agents. A plugin is a set of 1 to 4 skills that belong together. A skill is a short guide that an agent follows every time a certain kind of job comes up.

What the user wants it to do:
"""
${words.trim().slice(0, MAX_WORDS)}
"""

Rules:
- One skill for each kind of job. Do not split one job into several skills.
- Keep every rule, number, name and example the user gave. Do not invent facts about the user.
- STEPS is a numbered list of 4 to 9 short lines. One of them says what the finished result looks like.
- Results are drafts. No step may post, send, publish or buy.
- Plain words. No hype.

Answer in exactly this form, with nothing before or after it:
PLUGIN: two to four words
ABOUT: one short sentence about what it does
${MARK}
NAME: two to four words
WHEN: Use when ... (one sentence with the situations and the words the user might say)
STEPS:
1. ...
${MARK}
(the next skill in the same form, if there is one)`;

export const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export const skillFile = (name: string, description: string, steps: string): string =>
  `---\nname: ${slugOf(name)}\ndescription: ${JSON.stringify(description.replace(/\s+/g, ' '))}\n---\n\n${steps.trim()}\n`;

export function readPlugin(answer: string): Written {
  const [head, ...parts] = answer
    .replace(/\r\n/g, '\n')
    .replace(/^```\w*\n|\n```\s*$/g, '')
    .split(/^[\s*#]*={2,}\s*SKILL\s*={2,}[\s*]*$/im);
  const field = (label: string) =>
    head
      .match(new RegExp(`^[\\s*#]*${label}[*]*:(.*)$`, 'im'))?.[1]
      .replace(/^[\s*_`"“]+|[\s*_`"”]+$/g, '') ?? '';
  const skills = parts.filter((part) => part.trim()).map(readDraft);
  if (skills.length === 0) throw new Error('The model did not answer as asked.');
  return {
    name: field('PLUGIN') || skills[0].name,
    description: field('ABOUT'),
    files: skills.map((skill) => ({
      path: `skills/${slugOf(skill.name) || 'skill'}/SKILL.md`,
      text: skillFile(skill.name, skill.description, skill.instructions),
    })),
  };
}

export const draftPlugin = async (words: string): Promise<Written> =>
  readPlugin(await askForText('You write plugins for AI agents.', prompt(words)));
