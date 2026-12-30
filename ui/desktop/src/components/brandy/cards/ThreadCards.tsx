import { useNavigate } from 'react-router';
import { threadPath } from '../space/chat';
import { StateMark } from '../threads/StateMark';
import { useWork } from '../threads/useWork';
import { Face, Icon } from '../ui';
import { useThreadNotes } from '../workflows/store';
import type { ThreadLink } from './cards';

function ThreadCard({ thread }: { thread: ThreadLink }) {
  const navigate = useNavigate();
  const note = useThreadNotes()[thread.id];
  const { state, line } = useWork(thread.id);
  const agent = note?.agent ?? thread.agent;
  return (
    <li className={state ? `b-is-${state}` : undefined}>
      <button type="button" disabled={!state} onClick={() => navigate(threadPath(thread.id))}>
        <span className="b-thread-face">
          <Face agent={agent} className="b-xs" />
        </span>
        <span className="b-thread-t">
          <b>{note?.title || thread.title || 'Thread'}</b>
          <small>
            <em>{agent || 'Brandy'}</em>
            <span>{line}</span>
          </small>
        </span>
        {state && <StateMark state={state} />}
        {state && <Icon name="right" className="b-s" />}
      </button>
    </li>
  );
}

/** The threads that the main chat started, with what goes on in each of them. */
export function ThreadCards({ threads }: { threads: ThreadLink[] }) {
  return (
    <ul className="b-linkcards" aria-label="Threads">
      {threads.map((thread) => (
        <ThreadCard key={thread.id} thread={thread} />
      ))}
    </ul>
  );
}
