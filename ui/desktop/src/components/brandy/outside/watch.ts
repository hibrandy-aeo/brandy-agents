import { acpChatSessionStore, watchAcpChatSession } from '../../../acp/chatSessionStore';
import type { Ask } from '../../../brandy/api';
import { labelOf } from '../models/labels';
import { hasMail } from '../threads/mail';
import { changedFrom, viewOf, type Item, type View } from './view';

const PAUSE_MS = 80;

export interface ChatNews extends Omit<View, 'items'> {
  event: 'chat';
  chat: string;
  name: string;
  model: string;
  /** From this one on, `items` takes the place of what was there. */
  from: number;
  items: Item[];
}

const watched = new Map<string, () => void>();
const keyOf = (client: number, chat: string) => `${client} ${chat}`;
const tellers = new Set<{ chat: string; tell: () => void }>();
let asks: Ask[] = [];

/** The questions of the guardrails come from the app and not from the chat. */
export function setAsks(next: Ask[]): void {
  asks = next;
  tellers.forEach(({ tell }) => tell());
}

export const asksOf = (chat: string) => asks.filter(({ sessionId }) => sessionId === chat);

/** Tells a terminal about everything in a chat, and from then on what changes in it. */
export function watch(client: number, chat: string): void {
  unwatch(client, chat);
  let sent: Item[] = [];
  let said = '';
  let last = 0;
  let timer = 0;

  const send = () => {
    window.clearTimeout(timer);
    timer = 0;
    last = Date.now();
    const snapshot = acpChatSessionStore.getSnapshot(chat);
    if (!snapshot) return;
    const { items, ...view } = viewOf(snapshot, asksOf(chat), hasMail(chat));
    const { session } = snapshot;
    const model = session?.model_config?.model_name;
    const about = {
      ...view,
      name: session?.name ?? '',
      model: session?.provider_name && model ? labelOf(session.provider_name, model) : '',
    };
    const from = changedFrom(sent, items);
    const rest = JSON.stringify(about);
    if (said === rest && from === items.length && items.length === sent.length) return;
    sent = items;
    said = rest;
    const news: ChatNews = { event: 'chat', chat, from, items: items.slice(from), ...about };
    void window.electron.brandy.outside.tell(client, news);
  };

  /** Right away after a pause, because a hidden window gets its timers late. */
  const tell = () => {
    const wait = last + PAUSE_MS - Date.now();
    if (wait <= 0) send();
    else timer ||= window.setTimeout(send, wait);
  };

  const teller = { chat, tell };
  tellers.add(teller);
  const stop = watchAcpChatSession(chat, tell);
  watched.set(keyOf(client, chat), () => {
    window.clearTimeout(timer);
    tellers.delete(teller);
    stop();
  });
  send();
}

/** After something that the chat itself does not report, such as a message that waits. */
export const lookAgain = (chat: string) =>
  tellers.forEach((teller) => teller.chat === chat && teller.tell());

export function unwatch(client: number, chat: string): void {
  const key = keyOf(client, chat);
  watched.get(key)?.();
  watched.delete(key);
}

export function unwatchAll(client: number): void {
  for (const [key, stop] of watched) {
    if (!key.startsWith(`${client} `)) continue;
    stop();
    watched.delete(key);
  }
}
