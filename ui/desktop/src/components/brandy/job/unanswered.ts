import type { Message } from '../../../types/message';
import { textOf } from './documents';
import { troubleOf } from './trouble';

/** Small local models call tools that do not exist. The engine drops such a call and the job ends. */
export const NUDGE =
  'You stopped before you answered. If you called a tool, it does not exist or was called the wrong way. Use only the tools you were given, or answer in words.';

/** What the engine says itself after it asked a few times. */
const ENGINE_GAVE_UP = 'The model finished thinking but did not produce an answer.';

export const engineGaveUp = (message: Message) =>
  message.role === 'assistant' && textOf(message).startsWith(ENGINE_GAVE_UP);

export const isAnswer = (message: Message) =>
  message.role === 'assistant' &&
  !!textOf(message) &&
  !engineGaveUp(message) &&
  !troubleOf(message);

/** The model thought and then said and did nothing. */
export function endsUnanswered(messages: Message[]): boolean {
  const last = messages.at(-1);
  if (last?.role !== 'assistant' || last.metadata.outputTokenLimitReached) return false;
  if (textOf(last)) return engineGaveUp(last);
  return (
    last.content.some(({ type }) => type === 'thinking' || type === 'redactedThinking') &&
    last.content.every(({ type }) => type !== 'toolRequest' && type !== 'actionRequired')
  );
}

/** One nudge for each thing the user asks, so that a stuck model cannot go on forever. */
export function mayNudge(messages: Message[]): boolean {
  const asked = messages.findLast((message) => message.role === 'user' && textOf(message));
  return !!asked && textOf(asked) !== NUDGE;
}
