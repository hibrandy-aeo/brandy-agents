import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** What can be done with a message, which depends on the chat it is in. */
interface Talk {
  provider: string | null;
  model: string | null;
  sessionId?: string;
  reply?: (text: string) => void;
  startThread?: (text: string) => void;
  /** The answer at the end of the chat, which keeps its buttons in sight. */
  lastAnswer?: string;
  /** Asks for the last answer once more. */
  retry?: () => void;
}

const Context = createContext<Talk>({ provider: null, model: null });

export function TalkProvider({
  provider,
  model,
  sessionId,
  reply,
  startThread,
  lastAnswer,
  retry,
  children,
}: Talk & { children: ReactNode }) {
  const value = useMemo(
    () => ({ provider, model, sessionId, reply, startThread, lastAnswer, retry }),
    [provider, model, sessionId, reply, startThread, lastAnswer, retry]
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useTalk = () => useContext(Context);
