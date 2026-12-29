import { Choice } from '../ui';
import type { Repeat, Timing } from './automations';

const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'day', label: 'Every day' },
  { value: 'weekday', label: 'Weekdays' },
  { value: 'week', label: 'Every week' },
  { value: 'month', label: 'Every month' },
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function TimingFields({
  value,
  onChange,
}: {
  value: Timing;
  onChange: (value: Timing) => void;
}) {
  return (
    <div className="b-timing">
      <Choice
        label="How often"
        options={REPEATS}
        value={value.repeat}
        onChange={(repeat) => onChange({ ...value, repeat })}
      />
      <div className="b-timing-at">
        {value.repeat === 'week' && (
          <label>
            <span>Day</span>
            <select
              className="b-input"
              value={value.weekday}
              onChange={(event) => onChange({ ...value, weekday: Number(event.target.value) })}
            >
              {WEEK.map((day) => (
                <option key={day} value={day}>
                  {DAYS[day]}
                </option>
              ))}
            </select>
          </label>
        )}
        {value.repeat === 'month' && (
          <label>
            <span>Day of the month</span>
            <input
              type="number"
              min={1}
              max={28}
              className="b-input b-num"
              value={value.monthDay}
              onChange={(event) =>
                onChange({ ...value, monthDay: Number(event.target.value) || 1 })
              }
            />
          </label>
        )}
        <label>
          <span>Time</span>
          <input
            type="time"
            className="b-input"
            value={value.time}
            onChange={(event) => onChange({ ...value, time: event.target.value || '09:00' })}
          />
        </label>
      </div>
    </div>
  );
}
