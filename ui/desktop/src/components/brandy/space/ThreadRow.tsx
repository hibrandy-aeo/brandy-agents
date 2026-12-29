import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '../../../utils';
import { whenOf } from '../days';
import { copyJob, deleteJob, DeleteJob, RenameJob, saveJob } from '../jobs';
import { MoreMenu, type MenuItem } from '../menu';
import { StateMark } from '../threads/StateMark';
import type { ThreadItem } from '../threads/useThreads';
import { Face } from '../ui';
import { markRead } from '../workflows/automationRows';
import { noteThread } from '../workflows/store';
import { threadPath } from './chat';
import { useArtifacts } from './library';
import { ArtifactFace } from './Preview';
import { exhibitOfArtifact } from './stage';
import { useOpen } from './useOpen';

const MAX_FILES = 4;

/** One thread in the list: who works in it, what goes on, and what came out of it. */
export function ThreadRow({ thread }: { thread: ThreadItem }) {
  const navigate = useNavigate();
  const openLarge = useOpen();
  const { id, title, agent, line, at, group, unread, session, result } = thread;
  const files = useArtifacts().filter((artifact) => artifact.session === id);
  const [asking, setAsking] = useState<'rename' | 'delete' | null>(null);
  const close = () => setAsking(null);

  const open = () => {
    if (result?.unread) markRead(result);
    navigate(threadPath(id));
  };

  const copy = async () => {
    const copyId = await copyJob(id);
    if (copyId) navigate(threadPath(copyId));
  };

  const items: MenuItem[] = [
    { icon: 'edit', label: 'Rename', onSelect: () => setAsking('rename') },
    group === 'resolved'
      ? {
          icon: 'refresh',
          label: 'Reopen',
          onSelect: () => void noteThread(id, { resolved: false }),
        }
      : {
          icon: 'check',
          label: 'Resolve',
          onSelect: () => void noteThread(id, { resolved: true, unread: false }),
        },
  ];
  if (session) {
    items.push(
      { icon: 'copy', label: 'Make a copy', onSelect: () => void copy() },
      {
        icon: 'panel',
        label: 'Open in a new window',
        onSelect: () =>
          window.electron.createChatWindow({
            dir: session.workingDir,
            resumeSessionId: id,
            viewType: 'pair',
          }),
      },
      { icon: 'download', label: 'Save the conversation', onSelect: () => void saveJob(session) }
    );
  }
  items.push({ icon: 'bin', label: 'Delete', onSelect: () => setAsking('delete') });

  return (
    <li className={cn('b-thread', `b-is-${group}`, unread && 'b-is-new')}>
      <button type="button" className="b-thread-b" onClick={open}>
        <StateMark state={group} />
        <span className="b-thread-t">
          <span>
            <b>{title}</b>
            <Face agent={agent} className="b-xs" />
          </span>
          {line && <small>{line}</small>}
        </span>
        <span className="b-thread-w">
          {at > 0 && <time dateTime={new Date(at).toISOString()}>{whenOf(at)}</time>}
          {unread && <i className="b-new" role="img" aria-label="New" />}
        </span>
      </button>
      <MoreMenu label={`More for ${title}`} items={items} />
      {files.length > 0 && (
        <ul className="b-thread-files" aria-label={`Files from ${title}`}>
          {files.slice(0, MAX_FILES).map((artifact) => (
            <li key={artifact.id}>
              <button
                type="button"
                title={artifact.title}
                aria-label={`Open ${artifact.title}`}
                onClick={() => openLarge(files.map(exhibitOfArtifact), artifact.id, id)}
              >
                <ArtifactFace artifact={artifact} />
              </button>
            </li>
          ))}
          {files.length > MAX_FILES && <li>{files.length - MAX_FILES} more</li>}
        </ul>
      )}
      {asking === 'rename' && (
        <RenameJob
          id={id}
          name={title}
          onClose={close}
          onRenamed={(name) => void noteThread(id, { title: name })}
        />
      )}
      {asking === 'delete' && (
        <DeleteJob
          name={title}
          onClose={close}
          onConfirm={() => {
            close();
            void deleteJob(id);
          }}
        />
      )}
    </li>
  );
}
