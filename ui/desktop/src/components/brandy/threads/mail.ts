import { useEffect, useSyncExternalStore } from 'react';
import { AppEvents } from '../../../constants/events';
import type { UserInput } from '../../../types/message';

/** Messages from other chats. Each waits until the chat it goes to is there and has nothing to do. */
let boxes: ReadonlyMap<string, UserInput[]> = new Map();
const listeners = new Set<() => void>();

const put = (id: string, mail: UserInput[]) => {
  const next = new Map(boxes);
  if (mail.length > 0) next.set(id, mail);
  else next.delete(id);
  boxes = next;
  listeners.forEach((listener) => listener());
};

export function sendMail(sessionId: string, input: UserInput): void {
  put(sessionId, [...(boxes.get(sessionId) ?? []), input]);
  window.dispatchEvent(new CustomEvent(AppEvents.ADD_ACTIVE_SESSION, { detail: { sessionId } }));
}

if (typeof window !== 'undefined') {
  window.addEventListener(AppEvents.SESSION_DELETED, (event) => {
    const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;
    if (boxes.has(sessionId)) put(sessionId, []);
  });
}

export const hasMail = (sessionId: string) => boxes.has(sessionId);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Delivers one message at a time, because the next one can only follow the answer. */
export function useMail(
  sessionId: string,
  ready: boolean,
  submit: (input: UserInput) => void
): void {
  const mail = useSyncExternalStore(subscribe, () => boxes.get(sessionId));
  useEffect(() => {
    if (!ready || !mail) return;
    const [next, ...rest] = mail;
    put(sessionId, rest);
    submit(next);
  }, [sessionId, ready, mail, submit]);
}
