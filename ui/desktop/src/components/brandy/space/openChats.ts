import type { UserInput } from '../../../types/message';

export interface OpenChat {
  sessionId: string;
  initialMessage?: UserInput;
}

const MOST = 10;

/**
 * Puts a chat last, as the one used most recently, and lets go of the oldest ones.
 * A chat that is busy stays, because only an open chat can finish its work.
 */
export function withChat(
  open: OpenChat[],
  chat: OpenChat,
  isBusy: (sessionId: string) => boolean
): OpenChat[] {
  const known = open.find(({ sessionId }) => sessionId === chat.sessionId);
  const others = open.filter(({ sessionId }) => sessionId !== chat.sessionId);
  let tooMany = others.length + 1 - MOST;
  const kept = others.filter(
    ({ sessionId }) => tooMany <= 0 || isBusy(sessionId) || tooMany-- <= 0
  );
  return [
    ...kept,
    { ...known, ...chat, initialMessage: chat.initialMessage ?? known?.initialMessage },
  ];
}
