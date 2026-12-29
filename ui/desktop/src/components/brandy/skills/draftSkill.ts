import { acpChatSessionStore } from '../../../acp/chatSessionStore';
import { getTextAndImageContent } from '../../../types/message';
import { askForText } from '../askOnce';
import type { SkillDraft } from './skills';

/** More than this only makes a small model lose the thread. */
const MAX_SOURCE = 12000;

const prompt = (
  words: string,
  before?: SkillDraft
) => `Write a skill. A skill is a short guide that an AI marketing agent follows every time a certain kind of job comes up.

${
  before
    ? `The skill now:
"""
NAME: ${before.name}
WHEN: ${before.description}
STEPS:
${before.instructions}
"""

What has to change:`
    : 'What the user said, or a guide or example of theirs:'
}
"""
${words.trim().slice(0, MAX_SOURCE)}
"""

Rules:
- ${before ? 'Change only what was asked and keep the rest word for word.' : 'Keep every rule, number, name and example the user gave.'} Do not invent facts about the user.
- STEPS is a numbered list of 4 to 9 short lines that tell the agent what to do, in order.
- One step says what the finished result looks like: its parts, its length and its format.
- If the user named things to avoid, end with one line that starts with "Never".
- Results are drafts. No step may post, send, publish or buy.
- Only where a step needs it, name a tool in backticks: \`marketing__read_page\` reads a web page, \`marketing__site_crawl\` checks a whole site, \`marketing__check_post\` checks a social post.
- Plain words. No hype.

Answer in exactly this form, with nothing before or after it:
NAME: two to four words
WHEN: Use when ... (one sentence with the situations and the words the user might say)
STEPS:
1. ...`;

const clean = (text = '') => text.replace(/^[\s*_`"“]+|[\s*_`"”]+$/g, '');

export function readDraft(answer: string): SkillDraft {
  const text = answer.replace(/\r\n/g, '\n').replace(/^```\w*\n|\n```\s*$/g, '');
  const part = (label: string) =>
    clean(text.match(new RegExp(`^[\\s*#]*${label}[*]*:(.*)$`, 'im'))?.[1]);
  const steps = text.split(/^[\s*#]*STEPS[*]*:[*]*/im)[1]?.trim() ?? '';
  const draft = { name: part('NAME'), description: part('WHEN'), instructions: steps };
  if (!draft.name || !draft.description || !draft.instructions) {
    throw new Error('The model did not answer as asked.');
  }
  return draft;
}

/** A first draft without a model, from the user's own words. */
export function draftFromWords(words: string): SkillDraft {
  const text = words.trim();
  const [first] = text.replace(/^#+\s*/, '').split(/\n|\.\s/);
  const name = first
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  const lines = text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const listed = /^\s*(\d+[.)]|[-*#])\s/m.test(text);
  return {
    name: name.replace(/^./, (letter) => letter.toUpperCase()),
    description: `Use when the user asks for this: ${first.trim().slice(0, 160)}`,
    instructions: listed ? text : lines.map((line, index) => `${index + 1}. ${line}`).join('\n'),
  };
}

export async function draftSkill(
  words: string,
  before?: SkillDraft
): Promise<{ draft: SkillDraft; byModel: boolean }> {
  try {
    const answer = await askForText('You write skills for AI agents.', prompt(words, before));
    return { draft: readDraft(answer), byModel: true };
  } catch (error) {
    if (before) throw error;
    console.warn('[Brandy] Model draft failed, using the simple draft:', error);
    return { draft: draftFromWords(words), byModel: false };
  }
}

/** What was asked for in a job and how it ended, as the start of a skill. */
export function wordsOfJob(sessionId: string): string {
  const messages = (acpChatSessionStore.getSnapshot(sessionId)?.messages ?? []).filter(
    (message) => message.metadata.userVisible
  );
  const said = (role: string) =>
    messages
      .filter((message) => message.role === role)
      .map((message) => getTextAndImageContent(message).textContent.trim())
      .filter(Boolean);
  const asked = said('user').join('\n').slice(0, 4000);
  if (!asked) return '';
  const result = said('assistant').at(-1)?.slice(0, 5000);
  return `What I asked for:\n${asked}${result ? `\n\nThe result I want again next time:\n${result}` : ''}`;
}

/** Agents pick a skill by one line and then read all of it, so those are what to get right. */
export function tipsFor({ description, instructions }: SkillDraft): string[] {
  const tips: string[] = [];
  const when = description.trim();
  if (when && !/\b(when|whenever|before|after|for|if)\b/i.test(when)) {
    tips.push('Start “When to use it” with “Use when”, so agents know which jobs this is for.');
  } else if (when && when.length < 25) {
    tips.push('Say more about when to use it. Agents pick a skill by that line alone.');
  }
  const steps = instructions.trim();
  if (steps && steps.length < 80) {
    tips.push('Add what a good result looks like: its parts, its length and its format.');
  }
  if (steps.length > 12000) {
    tips.push('This is long. Agents read all of it in every such job, which takes time.');
  }
  return tips;
}
