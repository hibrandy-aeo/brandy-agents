import { AppEvents } from '../../../constants/events';
import type { UserInput } from '../../../types/message';

/** What the user sees and has typed while the engine still makes the chat. */
export interface Opening {
  message: UserInput;
  /** Written after that message and not sent yet. */
  typed: string;
}

const openings = new Map<string, Opening>();

/** Lets the chat go on from the picture that stood in for it. */
export const handOver = (sessionId: string, opening: Opening) => openings.set(sessionId, opening);

export const openingOf = (sessionId: string) => openings.get(sessionId) ?? null;

export const forgetOpening = (sessionId: string) => openings.delete(sessionId);

if (typeof window !== 'undefined') {
  window.addEventListener(AppEvents.SESSION_DELETED, (event) =>
    forgetOpening((event as CustomEvent<{ sessionId: string }>).detail.sessionId)
  );
}
