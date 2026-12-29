const DAY = 86400000;

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** The heading a list puts above everything from the same time. */
export function dayOf(time: number): string {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(time)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'This week';
  return new Date(time).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/** "Today", "Yesterday" or the date, for the line between the messages of two days. */
export function dayLine(time: number): string {
  const near = dayOf(time);
  if (near === 'Today' || near === 'Yesterday') return near;
  const thisYear = new Date(time).getFullYear() === new Date().getFullYear();
  return new Date(time).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: thisYear ? undefined : 'numeric',
  });
}

export const sameDay = (one: number, other: number) => startOfDay(one) === startOfDay(other);

/** The hour for today and yesterday, the date for anything older. */
export function whenOf(time: number): string {
  const recent = startOfDay(Date.now()) - startOfDay(time) <= DAY;
  return new Date(time).toLocaleString(
    undefined,
    recent ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' }
  );
}

/** "Today at 9:00 AM", or the full date. For lists where the time is all that tells items apart. */
export function dayAndTime(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const near = dayOf(date.getTime());
  const day =
    near === 'Today' || near === 'Yesterday'
      ? near
      : date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return `${day} at ${time}`;
}
