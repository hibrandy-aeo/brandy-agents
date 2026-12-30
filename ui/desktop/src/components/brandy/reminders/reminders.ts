import { useEffect, useState } from 'react';
import { AppEvents } from '../../../constants/events';
import { changeReminders, newId, readReminders, useReminderList } from '../workflows/store';
import { sameFor } from '../sameFor';
import type { Reminder } from './types';
import { nextTime } from './when';

/** Done ones stay for a while, so that one can be brought back. */
const KEEP_DONE = 30;
const LOOK_EVERY_MS = 15_000;

export const useReminders = useReminderList;

export const isOpen = ({ doneAt }: Reminder) => !doneAt;
export const isDue = (reminder: Reminder, now: number) => isOpen(reminder) && reminder.at <= now;

/** The time, moving on often enough for reminders. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const dueOf = sameFor((reminders: Reminder[], ids: string) =>
  ids ? reminders.filter(({ id }) => ids.split(' ').includes(id)).sort((a, b) => a.at - b.at) : []
);

/** What the user should hear about now, the oldest first. */
export function useDue(): Reminder[] {
  const now = useNow();
  const reminders = useReminders();
  const ids = reminders.filter((one) => isDue(one, now)).map(({ id }) => id);
  return dueOf(reminders, ids.join(' '));
}

export async function addReminder(
  reminder: Pick<Reminder, 'text' | 'at' | 'place' | 'thread' | 'repeat'>
): Promise<Reminder> {
  const added = { ...reminder, id: newId('reminder'), createdAt: Date.now() };
  await changeReminders((all) => [...all, added]);
  return added;
}

export const changeReminder = (id: string, patch: Partial<Reminder>) =>
  changeReminders((all) => all.map((one) => (one.id === id ? { ...one, ...patch } : one)));

export const laterReminder = (id: string, at: number) =>
  changeReminder(id, { at, doneAt: undefined });

/** One that repeats goes on to its next time. */
export async function finishReminder(id: string): Promise<void> {
  const now = Date.now();
  await changeReminders((all) => {
    const next = all.map((one) => {
      if (one.id !== id) return one;
      return one.repeat
        ? { ...one, at: nextTime(one.at, one.repeat, now) }
        : { ...one, doneAt: now };
    });
    const done = next.filter((one) => !isOpen(one)).sort((a, b) => b.doneAt! - a.doneAt!);
    const old = new Set(done.slice(KEEP_DONE));
    return next.filter((one) => !old.has(one));
  });
}

export const removeReminder = (id: string) =>
  changeReminders((all) => all.filter((one) => one.id !== id));

export async function openReminderOf(thread: string): Promise<Reminder | undefined> {
  return (await readReminders()).find((one) => one.thread === thread && isOpen(one));
}

if (typeof window !== 'undefined') {
  window.addEventListener(AppEvents.SESSION_DELETED, (event) => {
    const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;
    void readReminders().then((all) => {
      if (!all.some(({ thread }) => thread === sessionId)) return;
      void changeReminders((now) =>
        now.map((one) => (one.thread === sessionId ? { ...one, thread: undefined } : one))
      );
    });
  });
}
