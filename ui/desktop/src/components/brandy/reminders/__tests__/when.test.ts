import { describe, expect, it } from 'vitest';
import { askedTime } from '../teamReminders';
import { choicesFrom, nextTime, timeFrom } from '../when';

const time = (...parts: [number, number, number, number?, number?]) => {
  const [year, month, day, hours = 0, minutes = 0] = parts;
  return new Date(year, month - 1, day, hours, minutes).getTime();
};

describe('nextTime', () => {
  it('comes back once after a week away', () => {
    expect(nextTime(time(2026, 12, 1, 9), 'day', time(2026, 12, 8, 10))).toBe(time(2026, 12, 9, 9));
  });

  it('skips the weekend', () => {
    expect(nextTime(time(2027, 1, 1, 9), 'weekday', time(2027, 1, 1, 10))).toBe(
      time(2027, 1, 4, 9)
    );
  });

  it('keeps the last day of the month', () => {
    const january = time(2027, 1, 31, 9);
    expect(nextTime(january, 'month', january)).toBe(time(2027, 2, 28, 9));
    expect(nextTime(january, 'month', time(2027, 3, 1))).toBe(time(2027, 3, 31, 9));
  });
});

describe('choicesFrom', () => {
  it('offers the evening only while it is still ahead', () => {
    const labels = (hour: number) =>
      choicesFrom(new Date(2026, 11, 30, hour)).map(({ label }) => label);
    expect(labels(9)).toContain('This evening');
    expect(labels(20)).not.toContain('This evening');
  });

  it('means the Monday after this one on a Monday', () => {
    const monday = choicesFrom(new Date(2027, 0, 4, 9)).find((one) => one.label === 'Next Monday');
    expect(monday?.at).toBe(time(2027, 1, 11, 9));
  });
});

describe('the time an agent asks for', () => {
  const now = time(2026, 12, 30, 12);

  it('reads a date with a time, a date alone and minutes', () => {
    expect(askedTime({ at: '2026-12-31 14:30' }, now)).toBe(time(2026, 12, 31, 14, 30));
    expect(askedTime({ at: '2026-12-31T14:30:00' }, now)).toBe(time(2026, 12, 31, 14, 30));
    expect(askedTime({ at: '2026-12-31' }, now)).toBe(time(2026, 12, 31, 9));
    expect(askedTime({ in_minutes: 20 }, now)).toBe(now + 20 * 60_000);
    expect(askedTime({}, now)).toBeUndefined();
  });

  it('refuses the past and words, and says what time it is', () => {
    expect(() => askedTime({ at: '2026-12-29 09:00' }, now)).toThrow(/over.*now/);
    expect(() => askedTime({ at: 'tomorrow' }, now)).toThrow(/Write the time/);
  });

  it('is not a number for something that is no date', () => {
    expect(timeFrom('soon', '09:00')).toBeNaN();
  });
});
