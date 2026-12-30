import { useSyncExternalStore } from 'react';
import { AppEvents } from '../../../constants/events';
import { noteThread, readThreadNotes } from '../workflows/store';
import { thisRun } from './leftOver';

export type WorkState = 'idle' | 'working' | 'waiting' | 'error';

export interface ThreadStatus {
  state: WorkState;
  /** What it does right now, in the words of the line under the conversation. */
  doing: string;
  /** When it started on the last thing it was asked. */
  since: number;
}

export interface StatusDetail {
  sessionId: string;
  streamState: 'idle' | 'loading' | 'streaming' | 'error';
  messageCount?: number;
  /** It stands still until the user says yes or answers. */
  waiting?: boolean;
}

/** All open chats at once, since a thread goes on working while another one is on screen. */
let statuses: ReadonlyMap<string, ThreadStatus> = new Map();
const listeners = new Set<() => void>();
const shown = new Set<string>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const put = (id: string, status: ThreadStatus) => {
  statuses = new Map(statuses).set(id, status);
  listeners.forEach((listener) => listener());
};

const stateOf = ({ streamState, waiting }: StatusDetail): WorkState => {
  if (waiting) return 'waiting';
  if (streamState === 'streaming') return 'working';
  return streamState === 'error' ? 'error' : 'idle';
};

const isBusy = (state?: WorkState) => state === 'working' || state === 'waiting';

export const useBusyChats = () =>
  useSyncExternalStore(
    subscribe,
    () => [...statuses.values()].filter(({ state }) => isBusy(state)).length
  );

export const isAnyBusy = () => [...statuses.values()].some(({ state }) => isBusy(state));

export const isShown = (id: string) => shown.has(id);
const isSeen = (id: string) => isShown(id) && document.hasFocus();

/** Where the news began in the chats on screen, so it stays marked while the user reads it. */
let news: ReadonlyMap<string, number> = new Map();

const putNews = (next: Map<string, number>) => {
  news = next;
  listeners.forEach((listener) => listener());
};

export async function markUnread(id: string, since: number): Promise<void> {
  const note = (await readThreadNotes())[id];
  await noteThread(id, { unread: true, newSince: note?.unread ? note.newSince : since });
}

export async function markRead(id: string): Promise<void> {
  const note = (await readThreadNotes())[id];
  if (!note?.unread) return;
  if (note.newSince) putNews(new Map(news).set(id, note.newSince));
  await noteThread(id, { unread: false });
}

export const noteStopped = (id: string) => noteThread(id, { stopped: true });

/** The user went on, so nothing in this chat is new to them any more. */
export function forgetNews(id: string): void {
  if (!news.has(id)) return;
  const next = new Map(news);
  next.delete(id);
  putNews(next);
}

export const useNewSince = (id: string) => useSyncExternalStore(subscribe, () => news.get(id));

type Finished = (sessionId: string) => void;
const onFinished = new Set<Finished>();

/** Tells when a chat has nothing left to do. */
export function onThreadFinished(listener: Finished): () => void {
  onFinished.add(listener);
  return () => onFinished.delete(listener);
}

function onStatus(event: Event) {
  const detail = (event as CustomEvent<StatusDetail>).detail;
  const before = statuses.get(detail.sessionId);
  const state = stateOf(detail);
  if (before?.state === state) return;
  const starts = isBusy(state) && !isBusy(before?.state);
  put(detail.sessionId, {
    state,
    doing: isBusy(state) ? (before?.doing ?? '') : '',
    since: starts ? Date.now() : (before?.since ?? 0),
  });
  if (starts) void noteThread(detail.sessionId, { run: thisRun(), stopped: false });
  if (isBusy(before?.state) && !isBusy(state)) {
    void noteThread(detail.sessionId, { run: undefined });
    if (!isSeen(detail.sessionId)) void markUnread(detail.sessionId, before!.since);
    onFinished.forEach((listener) => listener(detail.sessionId));
  }
}

function onDeleted(event: Event) {
  const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;
  const next = new Map(statuses);
  next.delete(sessionId);
  statuses = next;
  forgetNews(sessionId);
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener(AppEvents.SESSION_DELETED, onDeleted);
  window.addEventListener(AppEvents.SESSION_STATUS_UPDATE, onStatus);
  window.addEventListener('focus', () => shown.forEach((id) => void markRead(id)));
}

export const statusOf = (id: string) => statuses.get(id);
export const isWorking = (id: string) => isBusy(statuses.get(id)?.state);

export function sayDoing(id: string, doing: string): void {
  const status = statuses.get(id);
  if (status && isBusy(status.state) && status.doing !== doing) put(id, { ...status, doing });
}

/** The chats the user can see now. What they show counts as read. */
export function setShownChats(ids: string[]): void {
  shown.clear();
  ids.forEach((id) => shown.add(id));
  news.forEach((_, id) => !shown.has(id) && forgetNews(id));
  if (document.hasFocus()) ids.forEach((id) => void markRead(id));
}

export const useStatuses = () => useSyncExternalStore(subscribe, () => statuses);

export const useStatus = (id: string) => useSyncExternalStore(subscribe, () => statuses.get(id));
