import type { Artifact } from '../../../brandy/api';
import { getToolRequests, getToolResponses, type Message } from '../../../types/message';
import { textOf } from '../job/documents';
import { parseUpdate } from '../threads/update';

export interface Checklist {
  steps: string[];
  done: number;
}

export interface ThreadLink {
  id: string;
  title: string;
  agent: string;
}

export interface ScheduledTask extends ThreadLink {
  when: string;
}

export interface Offer {
  services: string[];
  why: string;
}

/** What is shown for one thing the user asked, instead of the tool calls that made it. */
export interface TurnCards {
  checklist: Checklist | null;
  threads: ThreadLink[];
  tasks: ScheduledTask[];
  artifacts: Artifact[];
  /** Made in other threads, by id. */
  fromThreads: string[];
  offer: Offer | null;
  /** It ends with an answer, and not with a question or in the middle of the work. */
  answered: boolean;
}

export interface ChatCards {
  /** The cards of the turn that each message is part of. */
  turns: TurnCards[];
  /** The tool calls that a card stands for. */
  covered: ReadonlySet<string>;
}

const noCards = (): TurnCards => ({
  checklist: null,
  threads: [],
  tasks: [],
  artifacts: [],
  fromThreads: [],
  offer: null,
  answered: false,
});

export const onlyToolResponses = (message: Message) =>
  message.role === 'user' &&
  message.content.length > 0 &&
  message.content.every((content) => content.type === 'toolResponse');

/** The user, or another chat, says something. */
export const startsTurn = (message: Message) =>
  message.role === 'user' && message.metadata.userVisible && !onlyToolResponses(message);

type Step = { text?: unknown; title?: unknown; step?: unknown } | null | undefined;

const stepText = (step: Step) =>
  String(step?.text ?? step?.title ?? step?.step ?? step ?? '').trim();

/** Small models send lists as text, or as objects. */
export function stepsOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(stepText).filter(Boolean);
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.startsWith('[')) {
    try {
      return stepsOf(JSON.parse(text));
    } catch {
      // Not a list after all, so its lines are the steps.
    }
  }
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}

interface Call {
  name?: string;
  arguments?: Record<string, unknown>;
}

interface Shown {
  brandyThread?: ThreadLink;
  brandyTask?: ScheduledTask;
  brandyArtifact?: Artifact;
  brandyConnect?: Offer;
}

/** The last one wins, in the place of the first. */
const put = <T extends { id: string }>(list: T[], item: T) => {
  const at = list.findIndex(({ id }) => id === item.id);
  if (at === -1) list.push(item);
  else list[at] = item;
};

/** Only our own tools may put cards in a chat. */
const MAKES_CARDS = /^(marketing|threads|search)__/;

function add(cards: TurnCards, call: Call, shown: Shown): boolean {
  if (!MAKES_CARDS.test(call.name ?? '')) return false;
  if (call.name === 'marketing__checklist') {
    const steps = stepsOf(call.arguments?.steps);
    if (steps.length === 0) return false;
    const done = Math.round(Number(call.arguments?.done) || 0);
    cards.checklist = { steps, done: Math.min(steps.length, Math.max(0, done)) };
    return true;
  }
  if (shown.brandyThread) put(cards.threads, shown.brandyThread);
  else if (shown.brandyTask) put(cards.tasks, shown.brandyTask);
  else if (shown.brandyArtifact) put(cards.artifacts, shown.brandyArtifact);
  else if (shown.brandyConnect) cards.offer = shown.brandyConnect;
  else return false;
  return true;
}

function endsWithAnswer({ role, content }: Message): boolean {
  const last = content.findLast(({ type }) => type === 'text' || type.startsWith('tool'));
  const text = last?.type === 'text' ? last.text.trim() : '';
  return role === 'assistant' && text !== '' && !text.endsWith('?');
}

export function chatCards(messages: Message[]): ChatCards {
  const results = new Map(
    messages.flatMap(getToolResponses).map(({ id, toolResult }) => [
      id,
      toolResult as {
        status?: string;
        value?: { isError?: boolean; structuredContent?: Shown };
      },
    ])
  );
  const covered = new Set<string>();
  let cards = noCards();

  const turns = messages.map((message) => {
    if (startsTurn(message)) {
      cards = noCards();
      cards.fromThreads = parseUpdate(textOf(message))?.flatMap(({ files }) => files) ?? [];
    }
    for (const { id, toolCall } of getToolRequests(message)) {
      const call = (toolCall as { value?: Call }).value;
      const result = results.get(id);
      if (!call || result?.status === 'error' || result?.value?.isError) continue;
      if (add(cards, call, result?.value?.structuredContent ?? {})) covered.add(id);
    }
    cards.answered = endsWithAnswer(message);
    return cards;
  });
  return { turns, covered };
}
