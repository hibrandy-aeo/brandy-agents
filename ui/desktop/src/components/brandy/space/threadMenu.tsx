import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { acpExportSession, type SessionListItem } from '../../../acp/sessions';
import { toastError, toastSuccess, toastUndo } from '../../../toasts';
import { getTextAndImageContent } from '../../../types/message';
import type { Session } from '../../../types/session';
import { errorMessage } from '../../../utils/conversionUtils';
import { lastAnswer } from '../job/retry';
import { copyJob, deleteJob, DeleteJob, RenameJob, saveJob } from '../jobs';
import { itemForKey, type MenuItem } from '../menu';
import { laterItems } from '../reminders/later';
import {
  addReminder,
  isOpen,
  laterReminder,
  removeReminder,
  useReminders,
} from '../reminders/reminders';
import { ReminderSheet } from '../reminders/ReminderSheet';
import { momentOf } from '../reminders/words';
import { markRead } from '../threads/status';
import { markRead as markResultRead, type AutomationResult } from '../workflows/automationRows';
import { noteThread, readThreadNotes, useThreadNotes } from '../workflows/store';

export interface MenuThread {
  id: string;
  title: string;
  placeId: string;
  unread?: boolean;
  /** Missing until the engine has saved its first message. */
  session?: Pick<SessionListItem, 'id' | 'name' | 'workingDir'>;
  result?: AutomationResult;
  hasFiles?: boolean;
}

interface Follow {
  onOpen: (id: string) => void;
  onRenamed?: (name: string) => void;
  /** It was resolved, deleted or put aside as unread, so whoever shows it can go elsewhere. */
  onGone?: () => void;
}

async function copyAnswer(id: string): Promise<void> {
  try {
    const { conversation } = JSON.parse(await acpExportSession(id)) as Pick<
      Session,
      'conversation'
    >;
    const answer = lastAnswer(conversation ?? []);
    const message = conversation?.find((one) => one.id === answer?.id);
    const text = message ? getTextAndImageContent(message).textContent.trim() : '';
    if (!text) throw new Error('There is no finished answer in this thread yet.');
    await navigator.clipboard.writeText(text);
    toastSuccess({ title: 'Answer copied' });
  } catch (error) {
    toastError({ title: 'Could not copy it', msg: errorMessage(error, 'Try again.') });
  }
}

export async function resolveThreads(ids: string[]): Promise<void> {
  const before = await readThreadNotes();
  for (const id of ids) await noteThread(id, { resolved: true, unread: false });
  toastUndo({
    title: ids.length === 1 ? 'Thread resolved' : `${ids.length} threads resolved`,
    undo: async () => {
      for (const id of ids) await noteThread(id, { resolved: false, unread: !!before[id]?.unread });
    },
  });
}

/** Everything the user can do with a thread. The same wherever it is shown. */
export function useThreadMenu(
  { id, title, placeId, unread, session, result, hasFiles }: MenuThread,
  { onOpen, onRenamed, onGone }: Follow,
  extra: MenuItem[] = []
): { items: MenuItem[]; dialogs: ReactNode; onKeyDown: (event: KeyboardEvent) => void } {
  const note = useThreadNotes()[id];
  const reminder = useReminders().find((one) => one.thread === id && isOpen(one));
  const [asking, setAsking] = useState<'rename' | 'delete' | 'remind' | null>(null);
  const close = () => setAsking(null);

  const remind = async (at: number) => {
    if (reminder) await laterReminder(reminder.id, at);
    else await addReminder({ text: title, at, place: placeId, thread: id });
    toastSuccess({ title: 'Reminder set', msg: momentOf(at) });
  };
  const copy = async () => {
    const copied = await copyJob(id);
    if (copied) onOpen(copied);
  };
  const read = async () => {
    if (!unread) {
      await noteThread(id, { unread: true });
      onGone?.();
      return;
    }
    if (result?.unread) markResultRead(result);
    await markRead(id);
  };
  const resolve = async () => {
    if (note?.resolved) return noteThread(id, { resolved: false });
    await resolveThreads([id]);
    onGone?.();
  };

  const items: MenuItem[] = [];
  if (session) {
    items.push(
      {
        icon: 'panel',
        label: 'Open in a new window',
        shortcut: 'O',
        onSelect: () =>
          window.electron.createChatWindow({
            dir: session.workingDir,
            resumeSessionId: id,
            viewType: 'pair',
          }),
      },
      {
        icon: 'out',
        label: 'Share',
        items: [
          { icon: 'copy', label: 'Copy the last answer', onSelect: () => void copyAnswer(id) },
          {
            icon: 'download',
            label: 'Save the conversation',
            onSelect: () => void saveJob({ ...session, name: title }),
          },
        ],
      }
    );
  }
  items.push({
    icon: unread ? 'eye' : 'mail',
    label: unread ? 'Mark as read' : 'Mark as unread',
    shortcut: 'U',
    apart: !!session,
    onSelect: () => void read(),
  });
  if (hasFiles) {
    items.push({
      icon: 'image',
      label: note?.hideFiles ? 'Show its files' : 'Hide its files',
      onSelect: () => void noteThread(id, { hideFiles: !note?.hideFiles }),
    });
  }
  items.push(
    { icon: 'edit', label: 'Rename', shortcut: 'R', onSelect: () => setAsking('rename') },
    {
      icon: 'pin',
      label: note?.pinned ? 'Unpin' : 'Pin',
      shortcut: 'P',
      onSelect: () => void noteThread(id, { pinned: !note?.pinned }),
    },
    {
      icon: 'bell',
      label: reminder ? 'Change the reminder' : 'Add a reminder',
      items: [
        ...laterItems(
          (at) => void remind(at),
          () => setAsking('remind')
        ),
        ...(reminder
          ? [
              {
                icon: 'x' as const,
                label: 'Remove the reminder',
                onSelect: () => void removeReminder(reminder.id),
              },
            ]
          : []),
      ],
    }
  );
  if (session) items.push({ icon: 'copy', label: 'Make a copy', onSelect: () => void copy() });
  items.push({
    icon: note?.resolved ? 'refresh' : 'check',
    label: note?.resolved ? 'Reopen' : 'Resolve',
    shortcut: 'A',
    onSelect: () => void resolve(),
  });
  items.push(...extra);
  items.push({
    icon: 'bin',
    label: 'Delete',
    shortcut: 'Backspace',
    apart: true,
    onSelect: () => setAsking('delete'),
  });

  const dialogs = (
    <>
      {asking === 'rename' && (
        <RenameJob
          id={id}
          name={title}
          onClose={close}
          onRenamed={(name) => {
            void noteThread(id, { title: name });
            onRenamed?.(name);
          }}
        />
      )}
      {asking === 'delete' && (
        <DeleteJob
          name={title}
          onClose={close}
          onConfirm={async () => {
            close();
            if (await deleteJob(id)) onGone?.();
          }}
        />
      )}
      {asking === 'remind' && (
        <ReminderSheet
          reminder={reminder}
          start={{ text: title, place: placeId, thread: id }}
          onClose={close}
        />
      )}
    </>
  );

  const onKeyDown = (event: KeyboardEvent) => {
    const item = itemForKey(items, event);
    if (!item?.onSelect) return;
    event.preventDefault();
    item.onSelect();
  };

  return { items, dialogs, onKeyDown };
}
