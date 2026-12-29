import { getTextAndImageContent, getToolRequests, type Message } from '../../../types/message';
import { isFromTeam } from '../threads/role';
import { parseUpdate } from '../threads/update';

const isAsk = (message: Message): boolean => {
  if (message.role !== 'user' || !message.metadata.userVisible || !message.id) return false;
  const text = getTextAndImageContent(message).textContent;
  return !!text.trim() && !parseUpdate(text) && !isFromTeam(text);
};

/** The answer at the end of a chat, and what the user asked for it. */
export function lastAnswer(messages: Message[]): { id: string; ask?: Message } | null {
  const last = messages.at(-1);
  if (!last?.id || last.role !== 'assistant' || getToolRequests(last).length > 0) return null;
  return { id: last.id, ask: messages.findLast(isAsk) };
}
