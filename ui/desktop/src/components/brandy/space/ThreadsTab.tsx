import { useDeferredValue, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { acpImportSession } from '../../../acp/sessions';
import { AppEvents } from '../../../constants/events';
import { toastError } from '../../../toasts';
import { cn } from '../../../utils';
import { errorMessage } from '../../../utils/conversionUtils';
import { MoreMenu } from '../menu';
import { reloadSessions, useFoundSessions } from '../threads/sessions';
import { STATES } from '../threads/StateMark';
import type { ThreadGroup, ThreadItem } from '../threads/useThreads';
import { Btn, Icon, IconBtn, Problem } from '../ui';
import { useThreadNotes } from '../workflows/store';
import { timeAgo } from '../workflows/text';
import { useMadeHere } from './made';
import { MadeFace } from './Preview';
import { resolveThreads } from './threadMenu';
import { ThreadRow } from './ThreadRow';
import { useOpen } from './useOpen';

const GROUPS: ThreadGroup[] = ['waiting', 'working', 'review', 'idle', 'resolved'];
/** What the user can put away in one go, because nothing in it goes on. */
const TIDY = new Set<ThreadGroup>(['review', 'idle']);
const FIRST = 15;
const ON_STRIP = 20;
const DAY = 86400000;

function Strip() {
  const cards = useMadeHere().slice(0, ON_STRIP);
  const open = useOpen();
  const list = useRef<HTMLUListElement>(null);
  const [folded, setFolded] = useState(false);
  if (cards.length === 0) return null;

  const scroll = (way: 1 | -1) =>
    list.current?.scrollBy({ left: way * list.current.clientWidth * 0.8, behavior: 'smooth' });

  return (
    <section className="b-strip" aria-label="Files your agents made">
      <div className="b-strip-h">
        <button
          type="button"
          className="b-group-h"
          aria-expanded={!folded}
          onClick={() => setFolded(!folded)}
        >
          Artifacts
          <Icon name={folded ? 'right' : 'down'} className="b-s" />
        </button>
        {!folded && (
          <>
            <IconBtn icon="back" label="Newer" className="b-sm" onClick={() => scroll(-1)} />
            <IconBtn icon="right" label="Older" className="b-sm" onClick={() => scroll(1)} />
          </>
        )}
      </div>
      {!folded && (
        <ul ref={list}>
          {cards.map((card) => (
            <li key={card.exhibit.id}>
              <button
                type="button"
                title={card.exhibit.title}
                onClick={() =>
                  open(
                    cards.map(({ exhibit }) => exhibit),
                    card.exhibit.id,
                    card.session
                  )
                }
              >
                <MadeFace made={card} />
                <b>{card.exhibit.title}</b>
                <small>
                  {timeAgo(new Date(card.at).toISOString())}
                  {Date.now() - card.at < DAY && <i>New</i>}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Group({
  label,
  threads,
  folds,
  tidy,
}: {
  label: string;
  threads: ThreadItem[];
  folds: boolean;
  tidy?: boolean;
}) {
  const [folded, setFolded] = useState(folds);
  const [all, setAll] = useState(false);
  if (threads.length === 0) return null;
  const shown = all ? threads : threads.slice(0, FIRST);
  return (
    <section>
      <div className="b-group-row">
        <button
          type="button"
          className="b-group-h"
          aria-expanded={!folded}
          onClick={() => setFolded(!folded)}
        >
          {label}
          <small>{threads.length}</small>
          <Icon name={folded ? 'right' : 'down'} className="b-s" />
        </button>
        {tidy && !folded && threads.length > 1 && (
          <button
            type="button"
            className="b-link"
            onClick={() => void resolveThreads(threads.map(({ id }) => id))}
          >
            Resolve all
          </button>
        )}
      </div>
      {!folded && (
        <ul className="b-threads">
          {shown.map((thread) => (
            <ThreadRow key={thread.id} thread={thread} />
          ))}
        </ul>
      )}
      {!folded && threads.length > shown.length && (
        <button type="button" className="b-link b-more" onClick={() => setAll(true)}>
          Show all {threads.length}
        </button>
      )}
    </section>
  );
}

type Source = 'all' | 'yours' | 'automations';
const SOURCES: Record<Source, string> = {
  all: 'All threads',
  yours: 'Started by you or Brandy',
  automations: 'From schedules',
};

async function openSaved() {
  try {
    const file = await window.electron.selectImportSessionFile();
    if (!file) return;
    if (file.error) throw new Error(file.error);
    await acpImportSession(file.contents);
    window.dispatchEvent(new CustomEvent(AppEvents.SESSION_CREATED));
  } catch (e) {
    toastError({ title: 'Could not open this file', msg: errorMessage(e, 'Try another one.') });
  }
}

export function ThreadsTab({
  threads,
  loading,
  error,
  general,
}: {
  threads: ThreadItem[];
  loading: boolean;
  error: string;
  /** Chats that belong to no brand. */
  general?: boolean;
}) {
  const navigate = useNavigate();
  const notes = useThreadNotes();
  const [query, setQuery] = useState('');
  const words = useDeferredValue(query.trim());
  const { found, error: searchError, search } = useFoundSessions(words);
  const [source, setSource] = useState<Source>('all');

  const inText = new Set(found?.map(({ id }) => id));
  const matches = threads.filter(
    (thread) =>
      (source === 'all' || !!thread.result === (source === 'automations')) &&
      (!words ||
        inText.has(thread.id) ||
        `${thread.title} ${thread.agent} ${thread.line}`
          .toLowerCase()
          .includes(words.toLowerCase()))
  );
  const isPinned = ({ id, group }: ThreadItem) => !!notes[id]?.pinned && group !== 'resolved';
  const quiet = threads.length === 0 && !loading && !error;

  return (
    <>
      <div className="b-panel-tools">
        <div className="b-searchbox">
          <Icon name="search" />
          <input
            value={query}
            placeholder={general ? 'Search chats' : 'Search threads'}
            aria-label={general ? 'Search chats' : 'Search threads'}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <MoreMenu
          label="Which threads"
          button={
            <IconBtn
              icon="filter"
              label={`Which threads: ${SOURCES[source]}`}
              className={cn(source !== 'all' && 'b-on')}
            />
          }
          items={[
            ...(Object.keys(SOURCES) as Source[]).map((id) => ({
              icon: id === source ? ('check' as const) : ('threads' as const),
              label: SOURCES[id],
              onSelect: () => setSource(id),
            })),
            { icon: 'folder', label: 'Open a saved thread', onSelect: () => void openSaved() },
          ]}
        />
        <Btn icon="plus" onClick={() => navigate('/pair', { state: { general } })}>
          {general ? 'New chat' : 'New thread'}
        </Btn>
      </div>

      {(error || searchError) && (
        <Problem onRetry={() => (error ? reloadSessions() : void search())}>
          {error || searchError}
        </Problem>
      )}

      {!words && source === 'all' && !general && <Strip />}

      <Group
        key={`pinned-${words ? 'found' : 'all'}`}
        label="Pinned"
        folds={false}
        threads={matches.filter(isPinned)}
      />
      {GROUPS.map((id) => (
        <Group
          key={`${id}-${words ? 'found' : 'all'}`}
          label={STATES[id]}
          folds={id === 'resolved' && !words}
          tidy={TIDY.has(id) && !words}
          threads={matches.filter((thread) => thread.group === id && !isPinned(thread))}
        />
      ))}

      {quiet && (
        <div className="b-blank">
          <Icon name="threads" />
          <b>{general ? 'No general chats yet' : 'No threads yet'}</b>
          <p>
            {general
              ? 'For everything that has nothing to do with a brand. These chats do not read the notes of your brands.'
              : 'Ask for something in the main chat. Brandy opens a thread for each part of the job and gives it to the right agent.'}
          </p>
        </div>
      )}
      {!quiet && !loading && matches.length === 0 && (
        <p className="b-none">
          {words ? `Nothing found for “${words}”.` : 'No threads of this kind yet.'}
        </p>
      )}
    </>
  );
}
