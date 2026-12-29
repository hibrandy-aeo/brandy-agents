import type { Ask } from '../../brandy/api';
import { live } from './live';

const asks = live<Ask[]>([], (set) => {
  void window.electron.brandy.rules.asks().then(set);
  return window.electron.brandy.rules.onAsks(set);
});

/** What agents want to do right now that the guardrails hold back until the user answers. */
export const useAsks = asks.useValue;

const allowed = new Set<string>();

/** The guard names its files after the tool call, with anything unusual replaced. */
const askId = (toolCallId: string) => toolCallId.replace(/[^\w-]/g, '_').slice(0, 120);

export async function answerAsk(ask: Ask, allow: boolean): Promise<void> {
  if (allow) allowed.add(ask.id);
  asks.set(asks.get().filter((item) => item.id !== ask.id));
  await window.electron.brandy.rules.answer(ask.id, allow);
}

/** A chat that was stopped waits for no answer any more. */
export function dropAsks(sessionId: string): void {
  if (asks.get().some((ask) => ask.sessionId === sessionId)) {
    void window.electron.brandy.rules.drop(sessionId);
  }
}

/** The engine asks once more about the same call. The user has already said yes to it. */
export const wasAllowed = (toolCallId: string): boolean => allowed.delete(askId(toolCallId));
