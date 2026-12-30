import type { Repeat } from './types';

const MINUTE = 60_000;
const at = (day: Date, hours: number, minutes = 0) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).getTime();
const inDays = (now: Date, days: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

const MORNING = 9;
const EVENING = 18;

/** The times most people want, by name. */
export function choicesFrom(now: Date): { label: string; at: number }[] {
  const untilMonday = (8 - now.getDay()) % 7 || 7;
  return [
    { label: 'In an hour', at: now.getTime() + 60 * MINUTE },
    ...(now.getHours() < EVENING - 1 ? [{ label: 'This evening', at: at(now, EVENING) }] : []),
    { label: 'Tomorrow morning', at: at(inDays(now, 1), MORNING) },
    { label: 'Next Monday', at: at(inDays(now, untilMonday), MORNING) },
  ];
}

const isWeekend = (day: Date) => day.getDay() === 0 || day.getDay() === 6;

/** The next time it comes back, always after `now`, so a week away does not bring seven of them. */
export function nextTime(last: number, repeat: Repeat, now: number): number {
  const first = new Date(last);
  const step = (count: number): Date => {
    const next = new Date(first);
    if (repeat === 'month') {
      next.setDate(1);
      next.setMonth(first.getMonth() + count);
      const days = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(first.getDate(), days));
    } else {
      next.setDate(first.getDate() + count * (repeat === 'week' ? 7 : 1));
    }
    return next;
  };
  for (let count = 1; ; count++) {
    const next = step(count);
    if (next.getTime() > now && !(repeat === 'weekday' && isWeekend(next))) return next.getTime();
  }
}

const two = (value: number) => String(value).padStart(2, '0');

/** For a field where the user picks a day. */
export const dayField = (time: number) => {
  const day = new Date(time);
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
};

export const clockField = (time: number) => {
  const day = new Date(time);
  return `${two(day.getHours())}:${two(day.getMinutes())}`;
};

/** Reads "2026-12-31" with "09:00". Not a number when one of them is no date or time. */
export function timeFrom(day: string, clock: string): number {
  const date = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(day.trim());
  const time = /^(\d{1,2}):(\d{2})/.exec(clock.trim());
  if (!date || !time) return NaN;
  return new Date(+date[1], +date[2] - 1, +date[3], +time[1], +time[2]).getTime();
}
