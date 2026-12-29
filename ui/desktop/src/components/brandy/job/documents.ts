import { getTextAndImageContent, type Message } from '../../../types/message';
import { isSumUpTalk } from '../../context_management/SystemNotificationInline';
import { parseFromLead, parseFromThread } from '../threads/role';
import { parseUpdate } from '../threads/update';
import { parseStepMessage, parseWholeRun } from '../workflows/compile';
import { shortName } from '../workflows/text';
import type { WorkflowRun } from '../workflows/types';
import { troubleOf } from './trouble';

/** Answers shorter than this are read in the conversation, longer ones on the page beside it. */
const LONG = 280;

export interface JobDocument {
  title: string;
  agent: string;
  text: string;
  /** The answer it came from. */
  messageId?: string;
  /** What the agent said before the document itself. */
  say: string;
}

export const textOf = (message: Message) => getTextAndImageContent(message).textContent.trim();

export const isLong = (text: string) => text.length >= LONG;

/** The folder a finished piece of work gets, named so that folders sort by day. */
export const resultFolder = (finishedAt: string | undefined, name: string, about = '') =>
  `${new Date(finishedAt ?? Date.now()).toLocaleDateString('sv')} ${name} ${shortName(about, 40)}`.trim();

/** Models often greet or explain before the document. The first heading is where it starts. */
export function splitAnswer(text: string): { say: string; body: string } {
  const start = text.search(/^#{1,3} \S/m);
  if (start <= 0 || start > Math.min(700, text.length * 0.4)) return { say: '', body: text };
  return { say: text.slice(0, start).trim(), body: text.slice(start) };
}

export const headingOf = (text: string) => /^# (.+)$/m.exec(text)?.[1].replace(/[*_`]/g, '').trim();

/** The best answer in a stretch of messages: the newest one that is not just a short remark. */
function result(messages: Message[]): Message | undefined {
  const answers = messages.filter(
    (message) => message.role === 'assistant' && textOf(message) && !troubleOf(message)
  );
  const longest = Math.max(0, ...answers.map((message) => textOf(message).length));
  return answers.reverse().find((message) => textOf(message).length >= longest / 2);
}

export function toDocument(message: Message, title: string, agent: string): JobDocument {
  const { say, body } = splitAnswer(textOf(message));
  return { title, agent, text: body, say, messageId: message.id ?? undefined };
}

/** What a job that ran in one go made: its last real answer. */
export function finalDocument(messages: Message[], title: string, agent = '') {
  const answer = result(messages);
  return answer && toDocument(answer, title, agent);
}

/** What each step of a run made, in step order. A step that was sent twice counts from the last time. */
export function stepDocuments(
  run: Pick<WorkflowRun, 'steps'>,
  messages: Message[]
): (JobDocument | undefined)[] {
  const sent: { step: number; at: number }[] = [];
  messages.forEach((message, at) => {
    const step = message.role === 'user' && parseStepMessage(textOf(message));
    if (step) sent.push({ step: step.number - 1, at });
  });
  return run.steps.map(({ title, agent }, index) => {
    const last = sent.findLastIndex(({ step }) => step === index);
    if (last === -1) return undefined;
    const answer = result(messages.slice(sent[last].at + 1, sent[last + 1]?.at));
    return answer && toDocument(answer, title, agent);
  });
}

/** The job as one text, for keeping or sharing. */
export function conversationText(title: string, messages: Message[]): string {
  const parts = messages
    .filter(
      (message) =>
        message.metadata.userVisible &&
        textOf(message) &&
        !isSumUpTalk(message) &&
        !parseUpdate(textOf(message))
    )
    .map((message) => {
      const text = textOf(message);
      if (message.role !== 'user') return text;
      const step = parseStepMessage(text);
      if (step) return `## ${step.title}`;
      const run = parseWholeRun(text);
      if (run) return `*Scheduled: ${run.name}*`;
      const other = parseFromThread(text);
      if (other) return `**${other.title}:** ${other.text}`;
      const handed = parseFromLead(text);
      return handed === null ? `**You:** ${text}` : `**Brandy:** ${handed}`;
    });
  return [`# ${title}`, ...parts].join('\n\n');
}
