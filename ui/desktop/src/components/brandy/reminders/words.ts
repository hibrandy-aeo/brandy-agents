import { sameDay } from '../days';
import type { Repeat } from './types';

const DAY = 86400000;

export const REPEATS: { value: Repeat | 'never'; label: string }[] = [
  { value: 'never', label: 'Does not repeat' },
  { value: 'day', label: 'Every day' },
  { value: 'weekday', label: 'Every weekday' },
  { value: 'week', label: 'Every week' },
  { value: 'month', label: 'Every month' },
];

export const repeatLabel = (repeat: Repeat) => REPEATS.find(({ value }) => value === repeat)!.label;

export const clockOf = (time: number) =>
  new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** "Tomorrow at 9:00 AM", "Monday at 9:00 AM", or the date for anything further away. */
export function momentOf(time: number, now = Date.now()): string {
  const day = sameDay(time, now)
    ? 'Today'
    : sameDay(time, now + DAY)
      ? 'Tomorrow'
      : sameDay(time, now - DAY)
        ? 'Yesterday'
        : new Date(time).toLocaleDateString(
            undefined,
            time > now && time - now < 6 * DAY
              ? { weekday: 'long' }
              : {
                  day: 'numeric',
                  month: 'long',
                  year:
                    new Date(time).getFullYear() === new Date(now).getFullYear()
                      ? undefined
                      : 'numeric',
                }
          );
  return `${day} at ${clockOf(time)}`;
}
