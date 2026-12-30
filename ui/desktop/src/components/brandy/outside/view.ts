import type { AcpChatSessionSnapshot } from '../../../acp/chatSessionStore';
import type { Ask } from '../../../brandy/api';
import { ChatState } from '../../../types/chatState';
import {
  getAnyToolConfirmationData,
  getElicitationContent,
  getPendingToolConfirmationIds,
  getTextAndImageContent,
  getToolRequests,
  getToolResponses,
  type Message,
} from '../../../types/message';
import { askLines, askTitle } from '../AskHost';
import { chatCards, startsTurn, type Checklist } from '../cards/cards';
import { doingNow } from '../job/doing';
import { toolLine } from '../job/toolLine';
import { plainReason, troubleOf, wasOvercome, WHAT_WENT_WRONG } from '../job/trouble';
import { engineGaveUp, NUDGE } from '../job/unanswered';
import { GO_ON } from '../threads/leftOver';
import { isFromTeam } from '../threads/role';
import { parseUpdate } from '../threads/update';

/** One thing in a chat, as the terminal and VS Code show it. */
export type Item =
  | { kind: 'user' | 'text' | 'note'; text: string }
  | { kind: 'step'; id: string; ask: string; did: string; state: 'doing' | 'done' | 'failed' }
  | { kind: 'file'; title: string; path: string };

export interface Field {
  name: string;
  title: string;
  type: 'text' | 'number' | 'yes-no' | 'choice';
  options?: { value: string; title: string }[];
  needed: boolean;
}

/** What an agent waits for. */
export type Open =
  | { kind: 'ok'; id: string; title: string; lines: Line[]; always: boolean }
  | { kind: 'question'; id: string; title: string; fields: Field[] };
type Line = { label: string; text: string };

export interface View {
  items: Item[];
  state: 'working' | 'waiting' | 'idle';
  /** What the agent does right now, such as "Reading example.com". */
  doing: string;
  checklist: Checklist | null;
  asks: Open[];
}

const LONGEST = 2000;
const cut = (lines: Line[]) =>
  lines.map(({ label, text }) => ({
    label,
    text: text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text,
  }));

type Property = {
  type?: string;
  title?: string;
  description?: string;
  enum?: string[];
  enumNames?: string[];
  oneOf?: { const: string; title?: string }[];
};

function fieldsOf(schema: unknown): Field[] {
  const { properties = {}, required = [] } = (schema ?? {}) as {
    properties?: Record<string, Property>;
    required?: string[];
  };
  return Object.entries(properties).map(([name, property]) => {
    const options =
      property.oneOf?.map((one) => ({ value: one.const, title: one.title ?? one.const })) ??
      property.enum?.map((value, at) => ({ value, title: property.enumNames?.[at] ?? value }));
    const plain = { boolean: 'yes-no', number: 'number', integer: 'number' } as const;
    return {
      name,
      title: property.title ?? property.description ?? name,
      type: options ? 'choice' : (plain[property.type as keyof typeof plain] ?? 'text'),
      ...(options && { options }),
      needed: required.includes(name),
    };
  });
}

/** Questions of the guardrails come first, because the engine asks about the same step after them. */
export function openIn(messages: Message[], guard: Ask[]): Open[] {
  const waiting = getPendingToolConfirmationIds(messages);
  const asks: Open[] = guard.map((ask) => ({
    kind: 'ok',
    id: `guard:${ask.id}`,
    title: askTitle(ask),
    lines: cut(askLines(ask.input)),
    always: false,
  }));
  for (const message of messages) {
    const step = getAnyToolConfirmationData(message);
    if (step && waiting.has(step.id)) {
      asks.push({
        kind: 'ok',
        id: `step:${step.id}`,
        title: `An agent wants to ${toolLine(step.toolName, step.arguments).ask}`,
        lines: cut(askLines(step.arguments ?? {})),
        always: true,
      });
    }
    const question = getElicitationContent(message)?.data;
    const over = question as { isSubmitted?: boolean; isCancelled?: boolean } | undefined;
    if (question?.actionType === 'elicitation' && !over?.isSubmitted && !over?.isCancelled) {
      asks.push({
        kind: 'question',
        id: `question:${question.id}`,
        title: question.message || 'The tool needs more information.',
        fields: fieldsOf(question.requested_schema),
      });
    }
  }
  return asks;
}

const HIDDEN = new Set([NUDGE, GO_ON]);

type Call = { value?: { name?: string; arguments?: Record<string, unknown> } };
type Result = { status?: string; value?: { isError?: boolean } };

export function viewOf(
  { messages, chatState, sessionLoadError }: AcpChatSessionSnapshot,
  guard: Ask[] = [],
  comesNext = false
): View {
  const busy = chatState !== ChatState.Idle;
  const { turns, covered } = chatCards(messages);
  const results = new Map(
    messages.flatMap(getToolResponses).map(({ id, toolResult }) => [id, toolResult as Result])
  );
  const items: Item[] = [];
  const addFiles = (at: number) => {
    for (const { title, files } of turns[at]?.artifacts ?? []) {
      for (const { path } of files) items.push({ kind: 'file', title, path });
    }
  };

  messages.forEach((message, at) => {
    if (at > 0 && startsTurn(message)) addFiles(at - 1);
    if (!message.metadata.userVisible) return;
    const text = getTextAndImageContent(message).textContent.trim();
    if (message.role === 'user') {
      if (!text || !startsTurn(message) || HIDDEN.has(text)) return;
      const update = parseUpdate(text);
      if (update) {
        for (const { title } of update) items.push({ kind: 'note', text: `Finished: ${title}` });
      } else if (!isFromTeam(text)) items.push({ kind: 'user', text });
      return;
    }
    const trouble = troubleOf(message);
    if (trouble) {
      if (wasOvercome(messages, at, busy)) return;
      const why = plainReason(trouble.details);
      const said = WHAT_WENT_WRONG[trouble.kind];
      return void items.push({ kind: 'note', text: why ? `${said} ${why}` : said });
    }
    if (text && !engineGaveUp(message)) items.push({ kind: 'text', text });
    for (const { id, toolCall } of getToolRequests(message)) {
      const call = (toolCall as Call).value;
      if (!call?.name || covered.has(id)) continue;
      const { ask, did } = toolLine(call.name, call.arguments);
      const result = results.get(id);
      const failed = result?.status === 'error' || result?.value?.isError;
      const state = failed ? 'failed' : result || !busy ? 'done' : 'doing';
      items.push({ kind: 'step', id, ask, did, state });
    }
  });
  if (messages.length > 0) addFiles(messages.length - 1);
  if (sessionLoadError) items.push({ kind: 'note', text: sessionLoadError });

  const asks = openIn(messages, guard);
  const works = busy || comesNext;
  return {
    items,
    state: asks.length > 0 ? 'waiting' : works ? 'working' : 'idle',
    doing: works
      ? (doingNow(messages) ?? (items.at(-1)?.kind === 'text' ? 'Writing' : 'Thinking'))
      : '',
    checklist: turns.at(-1)?.checklist ?? null,
    asks,
  };
}

/** Where two lists start to differ, so that only the rest has to be sent. */
export function changedFrom(before: Item[], after: Item[]): number {
  const at = after.findIndex(
    (item, index) => JSON.stringify(item) !== JSON.stringify(before[index])
  );
  return at === -1 ? after.length : at;
}
