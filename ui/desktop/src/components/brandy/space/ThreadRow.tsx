import { useNavigate } from 'react-router';
import type { Artifact } from '../../../brandy/api';
import { cn } from '../../../utils';
import { whenOf } from '../days';
import { MoreMenu } from '../menu';
import { isOpen, useReminders } from '../reminders/reminders';
import { momentOf } from '../reminders/words';
import { StateMark } from '../threads/StateMark';
import type { ThreadItem } from '../threads/useThreads';
import { Face, Icon } from '../ui';
import { markRead } from '../workflows/automationRows';
import { useThreadNotes } from '../workflows/store';
import { threadPath } from './chat';
import { useArtifacts } from './library';
import { ArtifactCard } from './Preview';
import { exhibitOfArtifact } from './stage';
import { useThreadMenu } from './threadMenu';
import { useOpen } from './useOpen';

const MAX_FILES = 4;

function Files({ thread, title, files }: { thread: string; title: string; files: Artifact[] }) {
  const openLarge = useOpen();
  const open = (id: string) => openLarge(files.map(exhibitOfArtifact), id, thread);
  const more = files.length - MAX_FILES;
  return (
    <ul className="b-thread-files" aria-label={`Files from ${title}`}>
      {files.slice(0, MAX_FILES).map((artifact) => (
        <li key={artifact.id}>
          <button
            type="button"
            title={artifact.title}
            aria-label={`Open ${artifact.title}`}
            onClick={() => open(artifact.id)}
          >
            <ArtifactCard artifact={artifact} />
          </button>
        </li>
      ))}
      {more > 0 && (
        <li>
          <button type="button" className="b-thread-more" onClick={() => open(files[MAX_FILES].id)}>
            {more} more
          </button>
        </li>
      )}
    </ul>
  );
}

/** One thread in the list: who works in it, what goes on, and what came out of it. */
export function ThreadRow({ thread }: { thread: ThreadItem }) {
  const navigate = useNavigate();
  const { id, title, agent, line, at, group, unread, result } = thread;
  const note = useThreadNotes()[id];
  const reminder = useReminders().find((one) => one.thread === id && isOpen(one));
  const files = useArtifacts().filter((artifact) => artifact.session === id);
  const menu = useThreadMenu(
    { ...thread, hasFiles: files.length > 0 },
    { onOpen: (next) => navigate(threadPath(next)) }
  );

  const open = () => {
    if (result?.unread) markRead(result);
    navigate(threadPath(id));
  };

  return (
    <li className={cn('b-thread', `b-is-${group}`, unread && 'b-is-new')}>
      <button
        type="button"
        className="b-thread-b"
        aria-keyshortcuts="O U R P A Backspace"
        onClick={open}
        onKeyDown={menu.onKeyDown}
      >
        <StateMark state={group} />
        <span className="b-thread-t">
          <span>
            <b>{title}</b>
            <Face agent={agent} className="b-xs" />
          </span>
          {line && <small>{line}</small>}
        </span>
        <span className="b-thread-w">
          <span>
            {reminder && (
              <span className="b-thread-bell" title={`Reminder: ${momentOf(reminder.at)}`}>
                <Icon name="bell" className="b-s" />
              </span>
            )}
            {note?.pinned && <Icon name="pin" className="b-s" />}
            {at > 0 && <time dateTime={new Date(at).toISOString()}>{whenOf(at)}</time>}
          </span>
          {unread && <i className="b-new" role="img" aria-label="New" />}
        </span>
      </button>
      <MoreMenu label={`More for ${title}`} items={menu.items} />
      {files.length > 0 && !note?.hideFiles && <Files thread={id} title={title} files={files} />}
      {menu.dialogs}
    </li>
  );
}
