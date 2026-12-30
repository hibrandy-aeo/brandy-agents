import { useState } from 'react';
import { useNavigate } from 'react-router';
import { threadPath } from '../space/chat';
import { Btn, Field, Sheet } from '../ui';
import { addReminder, changeReminder, isOpen } from './reminders';
import type { Reminder, Repeat } from './types';
import { choicesFrom, clockField, dayField, timeFrom } from './when';
import { momentOf, REPEATS } from './words';

type Start = Pick<Reminder, 'text' | 'place' | 'thread'>;

/** Sets a reminder, or changes the one it is given. */
export function ReminderSheet({
  reminder,
  start,
  onClose,
}: {
  reminder?: Reminder;
  start?: Start;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [now] = useState(() => new Date());
  const [choices] = useState(() => choicesFrom(now));
  const from = reminder ?? start!;
  const [first] = useState(
    () => (reminder && isOpen(reminder) && reminder.at > Date.now() && reminder.at) || choices[0].at
  );
  const [text, setText] = useState(from.text);
  const [day, setDay] = useState(dayField(first));
  const [clock, setClock] = useState(clockField(first));
  const [repeat, setRepeat] = useState<Repeat | 'never'>(reminder?.repeat ?? 'never');
  const at = timeFrom(day, clock);
  const past = at <= Date.now();

  const pick = (time: number) => {
    setDay(dayField(time));
    setClock(clockField(time));
  };

  const save = async () => {
    const next = {
      text: text.trim(),
      at,
      repeat: repeat === 'never' ? undefined : repeat,
    };
    if (reminder) await changeReminder(reminder.id, { ...next, doneAt: undefined });
    else await addReminder({ ...next, place: from.place, thread: from.thread });
    onClose();
  };

  return (
    <Sheet label={reminder ? 'Change the reminder' : 'New reminder'} onClose={onClose}>
      <form
        className="b-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2 className="b-h2">{reminder ? 'Change the reminder' : 'New reminder'}</h2>
        <Field label="Remind me of">
          <input
            className="b-input"
            data-first
            value={text}
            maxLength={300}
            placeholder="Check the replies to the October offer"
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <div className="b-remind-when">
          <Field label="Day">
            <input
              type="date"
              className="b-input"
              value={day}
              min={dayField(now.getTime())}
              onChange={(event) => setDay(event.target.value)}
            />
          </Field>
          <Field label="Time">
            <input
              type="time"
              className="b-input"
              value={clock}
              onChange={(event) => setClock(event.target.value)}
            />
          </Field>
          <Field label="Repeat">
            <select
              className="b-input"
              value={repeat}
              onChange={(event) => setRepeat(event.target.value as Repeat | 'never')}
            >
              {REPEATS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="b-remind-quick" role="group" aria-label="Times you may want">
          {choices.map((choice) => (
            <button
              key={choice.label}
              type="button"
              className="b-chip"
              title={momentOf(choice.at)}
              onClick={() => pick(choice.at)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <p className="b-dim b-remind-note">
          {Number.isNaN(at)
            ? 'Pick a day and a time.'
            : past
              ? 'This time is over. Pick a later one.'
              : 'Brandy asks you in the chat when it is time. With the app closed, you see it at the next start.'}
        </p>
        <div className="b-act b-end">
          {from.thread && (
            <Btn
              className="b-to-left"
              onClick={() => {
                onClose();
                navigate(threadPath(from.thread!));
              }}
            >
              Open its thread
            </Btn>
          )}
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" look="primary" disabled={!text.trim() || Number.isNaN(at) || past}>
            {reminder ? 'Save' : 'Set the reminder'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
