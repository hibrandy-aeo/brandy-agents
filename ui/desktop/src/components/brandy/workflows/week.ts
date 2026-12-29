import type { AutomationRow } from './automationRows';

export interface Upcoming {
  row: AutomationRow;
  at: Date;
}

const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** The time a schedule runs on this day, or null when it does not or cannot be told. */
export function runOn(cron: string, day: Date): Date | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 6) return null;
  const [, minute, hour, dayOfMonth, month, dayOfWeek] = parts;
  if (!/^\d+$/.test(minute) || !/^\d+$/.test(hour) || month !== '*') return null;
  if (dayOfMonth !== '*' && dayOfMonth !== '?' && Number(dayOfMonth) !== day.getDate()) return null;
  if (!onWeekday(dayOfWeek.toUpperCase(), day.getDay())) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(hour), Number(minute));
}

function onWeekday(field: string, weekday: number): boolean {
  if (field === '*' || field === '?') return true;
  return field.split(',').some((part) => {
    const [from, to = from] = part.split('-').map(weekdayNumber);
    return from <= to ? weekday >= from && weekday <= to : weekday >= from || weekday <= to;
  });
}

const weekdayNumber = (text: string): number => {
  const named = DAY_NAMES.indexOf(text);
  return named >= 0 ? named : Number(text) % 7;
};

export const nextDays = (count: number, from = new Date()): Date[] =>
  Array.from(
    { length: count },
    (_, index) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + index)
  );

/** Every run in the coming days, soonest first. */
export function upcoming(rows: AutomationRow[], days = 7, from = new Date()): Upcoming[] {
  return nextDays(days, from)
    .flatMap((day) =>
      rows
        .filter((row) => !row.job.paused && row.automation.trigger === 'schedule')
        .flatMap((row) => {
          const at = runOn(row.job.cron, day);
          return at && at > from ? [{ row, at }] : [];
        })
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export const clock = (date: Date): string =>
  date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const weekday = (date: Date): string =>
  date.toLocaleDateString(undefined, { weekday: 'short' });
