import { acpReadAllConfig } from '../../../acp/config';
import { subscribeToAcpRecovery } from '../../../acp/acpConnection';
import { getConfiguredGooseExtensions } from '../../../acp/extensions';
import { revealSession } from '../../../acp/chatSessionController';
import { acpDeleteSession } from '../../../acp/sessions';
import type { Session } from '../../../types/session';

/**
 * The engine answers a new chat only once all of its tools have started, which takes seconds with
 * online ones. So one chat without a message is made while the user still writes.
 */
interface Spare {
  key: string;
  madeAt: number;
  session: Promise<Session>;
}

/** Connections of its tools may be gone after that. */
const FRESH_MS = 30 * 60_000;
/** An idle chat costs memory, so it goes soon after the user went elsewhere. */
const KEEP_MS = 60_000;

let spare: Spare | null = null;
let leaving: number | undefined;

/** The engine lists the same settings in another order each time. */
const inOrder = (_key: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;

/** Everything the engine reads when it makes a chat. A change makes the spare one wrong. */
async function keyOf(wish: unknown): Promise<string> {
  const settings = await Promise.all([acpReadAllConfig(), getConfiguredGooseExtensions()]);
  return JSON.stringify([wish, settings], inOrder);
}

const isGood = (key: string) =>
  spare !== null && spare.key === key && Date.now() - spare.madeAt < FRESH_MS;

export function dropSpare(): void {
  window.clearTimeout(leaving);
  const old = spare;
  spare = null;
  old?.session.then(({ id }) => acpDeleteSession(id)).catch(() => {});
}

/** For when the user leaves the page where a chat begins. */
export function dropSpareSoon(): void {
  window.clearTimeout(leaving);
  leaving = window.setTimeout(dropSpare, KEEP_MS);
}

export type MakeSession = (hidden: boolean) => Promise<Session>;

export async function prepareSpare(wish: unknown, make: MakeSession): Promise<void> {
  window.clearTimeout(leaving);
  const key = await keyOf(wish);
  if (isGood(key)) return;
  dropSpare();
  const mine: Spare = { key, madeAt: Date.now(), session: make(true) };
  spare = mine;
  // The reason comes up again when the user sends, which is when it matters.
  mine.session.catch(() => spare === mine && (spare = null));
}

/** The prepared chat when it still fits what the user wants now, or a new one. */
export async function takeSpare(wish: unknown, make: MakeSession): Promise<Session> {
  if (!spare) return make(false);
  const key = await keyOf(wish);
  if (!isGood(key)) {
    dropSpare();
    return make(false);
  }
  const { session } = spare!;
  spare = null;
  window.clearTimeout(leaving);
  try {
    const taken = await session;
    revealSession(taken.id);
    return taken;
  } catch {
    return make(false);
  }
}

if (typeof window !== 'undefined') {
  subscribeToAcpRecovery(dropSpare);
  window.addEventListener('pagehide', dropSpare);
}
