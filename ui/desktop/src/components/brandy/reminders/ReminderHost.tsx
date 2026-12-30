import { useEffect } from 'react';
import { changeReminder, isDue, useNow, useReminders } from './reminders';
import { readReminders } from '../workflows/store';

/** Tells the user outside the app when it is time. In the app, the main chat asks. */
async function tell(id: string): Promise<void> {
  await navigator.locks.request(`brandy-remind-${id}`, async () => {
    const reminder = (await readReminders()).find((one) => one.id === id);
    if (!reminder || !isDue(reminder, Date.now()) || reminder.told === reminder.at) return;
    await changeReminder(id, { told: reminder.at });
    await window.electron.brandy.notify({
      kind: 'reminders',
      title: reminder.text,
      body: 'You wanted to be reminded of this. Brandy is ready to go on.',
      route: '/',
    });
  });
}

export function ReminderHost() {
  const now = useNow();
  const reminders = useReminders();
  useEffect(() => {
    reminders
      .filter((one) => isDue(one, now) && one.told !== one.at)
      .forEach(({ id }) => void tell(id));
  }, [reminders, now]);
  return null;
}
