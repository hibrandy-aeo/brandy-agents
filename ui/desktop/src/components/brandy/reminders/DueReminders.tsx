import { useState } from 'react';
import { useNavigate } from 'react-router';
import { threadPath } from '../space/chat';
import { useHere } from '../space/here';
import { useEveryThread } from '../threads/useThreads';
import { MoreMenu } from '../menu';
import { Btn, Spark } from '../ui';
import { laterItems } from './later';
import { finishReminder, laterReminder, useDue } from './reminders';
import { ReminderSheet } from './ReminderSheet';
import type { Reminder } from './types';
import { momentOf } from './words';

const ABOUT_AN_HOUR = 3600_000;

/** What goes to Brandy when the user wants to go on with it. */
export const goOnText = (text: string) =>
  `You reminded me of this: ${text}\n\nLet's go on with it.`;

/**
 * Brandy asks in the chat about what the user wanted to be reminded of. It costs nothing.
 * With `chat`, only about that one.
 */
export function DueReminders({ submit, chat }: { submit: (text: string) => void; chat?: string }) {
  const navigate = useNavigate();
  const { places, placeId } = useHere();
  const { threads } = useEveryThread();
  const [other, setOther] = useState<Reminder | null>(null);
  // What belongs to no brand has no main chat of its own, so any of them may ask.
  const due = useDue().filter(({ place, thread }) =>
    chat ? thread === chat : place === placeId || !places.some(({ id }) => id === place)
  );
  const [reminder] = due;
  if (!reminder && !other) return null;

  const goOn = async () => {
    await finishReminder(reminder.id);
    if (reminder.thread && !chat) navigate(threadPath(reminder.thread));
    else submit(goOnText(reminder.text));
  };
  const thread = threads.find(({ id }) => id === reminder?.thread);
  const late = !!reminder && Date.now() - reminder.at > ABOUT_AN_HOUR;

  return (
    <>
      {reminder && (
        <div className="b-due" role="status">
          <Spark />
          <div>
            <p>
              You asked me to remind you: <b>{reminder.text}</b>
            </p>
            <small>
              {thread && !chat && thread.title !== reminder.text && `In “${thread.title}”. `}
              {late &&
                `That was for ${momentOf(reminder.at).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}. `}
              Would you like to go on with it now?
              {due.length > 1 && ` ${due.length - 1} more after this.`}
            </small>
          </div>
          <span className="b-pair">
            <Btn onClick={() => void finishReminder(reminder.id)}>Done</Btn>
            <MoreMenu
              label="Remind me later"
              side="top"
              button={<Btn>Later</Btn>}
              items={laterItems(
                (at) => void laterReminder(reminder.id, at),
                () => setOther(reminder)
              )}
            />
            <Btn look="ink" onClick={() => void goOn()}>
              Go on
            </Btn>
          </span>
        </div>
      )}
      {other && <ReminderSheet reminder={other} onClose={() => setOther(null)} />}
    </>
  );
}
