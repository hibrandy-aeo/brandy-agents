import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '../../../utils';
import { MoreMenu } from '../menu';
import { threadPath } from '../space/chat';
import { useHere } from '../space/here';
import { useEveryThread } from '../threads/useThreads';
import { Btn, Icon, IconBtn } from '../ui';
import { laterItems } from './later';
import {
  changeReminder,
  finishReminder,
  isDue,
  isOpen,
  laterReminder,
  removeReminder,
  useNow,
  useReminders,
} from './reminders';
import { ReminderSheet } from './ReminderSheet';
import type { Reminder } from './types';
import { momentOf, repeatLabel } from './words';

function Row({
  reminder,
  now,
  onEdit,
}: {
  reminder: Reminder;
  now: number;
  onEdit: (reminder: Reminder) => void;
}) {
  const navigate = useNavigate();
  const { places } = useHere();
  const { threads } = useEveryThread();
  const { id, text, at, repeat, doneAt } = reminder;
  const thread = threads.find((one) => one.id === reminder.thread);
  const place = places.find((one) => one.id === reminder.place);
  const due = isDue(reminder, now);
  const facts = [
    doneAt ? `Done ${momentOf(doneAt, now).toLowerCase()}` : momentOf(at, now),
    repeat && repeatLabel(repeat).toLowerCase(),
    place?.name,
    thread && thread.title !== text && `“${thread.title}”`,
  ].filter(Boolean);

  return (
    <li className={cn('b-remind', due && 'b-is-due', doneAt && 'b-is-done')}>
      <IconBtn
        icon={doneAt ? 'refresh' : 'check'}
        label={doneAt ? 'Bring it back' : 'Done'}
        className="b-remind-tick"
        onClick={() => (doneAt ? onEdit(reminder) : void finishReminder(id))}
      />
      <button type="button" className="b-remind-b" onClick={() => onEdit(reminder)}>
        <b>{text}</b>
        <small>{facts.join(', ')}</small>
      </button>
      <MoreMenu
        label={`More for ${text}`}
        items={[
          ...(isOpen(reminder)
            ? [
                {
                  icon: 'bell' as const,
                  label: due ? 'Remind me later' : 'Move it',
                  items: laterItems(
                    (next) => void laterReminder(id, next),
                    () => onEdit(reminder)
                  ),
                },
                { icon: 'edit' as const, label: 'Change', onSelect: () => onEdit(reminder) },
              ]
            : []),
          ...(repeat && !doneAt
            ? [
                {
                  icon: 'stop' as const,
                  label: 'Stop repeating',
                  onSelect: () => void changeReminder(id, { repeat: undefined }),
                },
              ]
            : []),
          ...(thread
            ? [
                {
                  icon: 'threads' as const,
                  label: 'Open its thread',
                  onSelect: () => navigate(threadPath(thread.id)),
                },
              ]
            : []),
          {
            icon: 'bin',
            label: 'Delete',
            apart: isOpen(reminder),
            onSelect: () => void removeReminder(id),
          },
        ]}
      />
    </li>
  );
}

/** All that the user wants to be reminded of, whichever brand it belongs to. */
export function RemindersTab() {
  const { placeId } = useHere();
  const now = useNow();
  const reminders = useReminders();
  const [open, setOpen] = useState<Reminder | 'new' | null>(null);
  const [showsDone, setShowsDone] = useState(false);
  const byTime = [...reminders].sort((a, b) => a.at - b.at);
  const due = byTime.filter((one) => isDue(one, now));
  const coming = byTime.filter((one) => isOpen(one) && !isDue(one, now));
  const done = byTime.filter((one) => !isOpen(one)).sort((a, b) => b.doneAt! - a.doneAt!);
  const rows = (some: Reminder[]) => (
    <ul className="b-reminds">
      {some.map((reminder) => (
        <Row key={reminder.id} reminder={reminder} now={now} onEdit={setOpen} />
      ))}
    </ul>
  );

  return (
    <>
      <div className="b-panel-tools">
        <p className="b-dim b-grow">
          Ask Brandy in the chat, such as “Remind me tomorrow at 9 to check the ads”.
        </p>
        <Btn icon="plus" onClick={() => setOpen('new')}>
          New reminder
        </Btn>
      </div>
      {due.length > 0 && (
        <section>
          <h2 className="b-group-h">
            Due now <small>{due.length}</small>
          </h2>
          {rows(due)}
        </section>
      )}
      {coming.length > 0 && (
        <section>
          <h2 className="b-group-h">
            Coming up <small>{coming.length}</small>
          </h2>
          {rows(coming)}
        </section>
      )}
      {done.length > 0 && (
        <section>
          <button
            type="button"
            className="b-group-h"
            aria-expanded={showsDone}
            onClick={() => setShowsDone(!showsDone)}
          >
            Done <small>{done.length}</small>
            <Icon name={showsDone ? 'down' : 'right'} className="b-s" />
          </button>
          {showsDone && rows(done)}
        </section>
      )}
      {reminders.length === 0 && (
        <div className="b-blank">
          <Icon name="bell" />
          <b>No reminders yet</b>
          <p>
            When it is time, Brandy asks you in the chat if you want to go on. You can also set a
            reminder from the menu of a thread.
          </p>
        </div>
      )}
      {open && (
        <ReminderSheet
          reminder={open === 'new' ? undefined : open}
          start={{ text: '', place: placeId }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
