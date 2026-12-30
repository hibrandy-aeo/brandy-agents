import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toastError } from '../../../toasts';
import { cn } from '../../../utils';
import { errorMessage } from '../../../utils/conversionUtils';
import { MoreMenu, type MenuItem } from '../menu';
import { ProjectSheet } from '../projects/ProjectSheet';
import { GENERAL } from '../space/general';
import { useHere } from '../space/here';
import { useMade, type Made, type MadeKind } from '../space/made';
import { MadeFace } from '../space/Preview';
import { ScheduledTab } from '../space/ScheduledTab';
import { useFoundSessions } from '../threads/sessions';
import { useEveryThread, type ThreadItem } from '../threads/useThreads';
import type { IconName } from '../marks';
import { Btn, Face, Icon, IconBtn, Page, Tabs } from '../ui';
import { NO_BRAND } from '../workflows/store';
import { timeAgo } from '../workflows/text';
import { MakeRow, MAKEABLE, useMake } from './make';
import { inLibrary, type LibraryItem } from './items';
import { useOpenItem } from './useOpenItem';

type Show = 'recents' | 'artifacts' | 'chats' | 'scheduled';
const SHOWS: { id: Show; label: string; icon: IconName }[] = [
  { id: 'recents', label: 'Recents', icon: 'history' },
  { id: 'artifacts', label: 'Artifacts', icon: 'library' },
  { id: 'chats', label: 'Chats', icon: 'chat' },
  { id: 'scheduled', label: 'Scheduled', icon: 'automations' },
];

const KINDS: Record<MadeKind, string> = {
  document: 'Documents',
  sheet: 'Sheets',
  image: 'Images',
  video: 'Videos',
  page: 'Web pages',
  code: 'Code',
};

const AT_ONCE = 24;
const LAYOUT_KEY = 'brandy_library_layout';

type Layout = 'grid' | 'list';
const savedLayout = (): Layout => (localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid');

const when = (at: number) => timeAgo(new Date(at).toISOString());

const act = (work: Promise<unknown>, title: string) =>
  void work.catch((e) => toastError({ title, msg: errorMessage(e, 'Try again.') }));

const menuOf = ({ exhibit }: Made): MenuItem[] => {
  const { path } = exhibit.files[0];
  return [
    {
      icon: 'out',
      label: 'Open in its own app',
      onSelect: () => act(window.electron.brandy.files.open(path), 'It did not open'),
    },
    {
      icon: 'folder',
      label: 'Show in its folder',
      onSelect: () => act(window.electron.brandy.files.reveal(path), 'The folder did not open'),
    },
  ];
};

function ThreadFace({ thread }: { thread: ThreadItem }) {
  return (
    <span className="b-face-chat">
      <Face agent={thread.agent} />
      {thread.line && <span>{thread.line}</span>}
    </span>
  );
}

function Items({
  items,
  layout,
  placeName,
}: {
  items: LibraryItem[];
  layout: Layout;
  placeName: (id?: string) => string;
}) {
  const open = useOpenItem(items);
  const [most, setMost] = useState(AT_ONCE);
  return (
    <>
      <ul className={layout === 'grid' ? 'b-shelfcards' : 'b-shelfrows'}>
        {items.slice(0, most).map((item) => {
          const { made, thread, title, at } = item;
          const place = placeName(made?.placeId ?? thread?.placeId);
          return (
            <li key={item.id}>
              <button type="button" title={title} onClick={() => void open(item)}>
                {made && <MadeFace made={made} large={layout === 'grid'} />}
                {thread &&
                  (layout === 'grid' ? (
                    <ThreadFace thread={thread} />
                  ) : (
                    <Face agent={thread.agent} />
                  ))}
                <span className="b-shelf-t">
                  <b>{title}</b>
                  <small>
                    {[place, when(at)].filter(Boolean).join(', ')}
                    {thread?.group === 'waiting' && <i>Needs you</i>}
                  </small>
                </span>
              </button>
              {made && <MoreMenu label={`More for ${title}`} items={menuOf(made)} />}
            </li>
          );
        })}
      </ul>
      {items.length > most && (
        <Btn className="b-more-items" onClick={() => setMost(most + AT_ONCE)}>
          Show more
        </Btn>
      )}
    </>
  );
}

/** Everything the agents made, all chats and all schedules, across the brands. */
export default function LibraryView() {
  const navigate = useNavigate();
  const make = useMake();
  const [params, setParams] = useSearchParams();
  const asked = params.get('show');
  const show = SHOWS.find(({ id }) => id === asked)?.id ?? 'recents';
  const { places } = useHere();
  const made = useMade();
  const { threads, loading } = useEveryThread();
  const [query, setQuery] = useState('');
  const words = useDeferredValue(query.trim());
  const { found } = useFoundSessions(words);
  const [kind, setKind] = useState<MadeKind | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [layout, setLayout] = useState(savedLayout);
  const [adding, setAdding] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const items = useMemo(
    () =>
      inLibrary({
        made: show === 'chats' ? [] : made,
        threads: show === 'artifacts' || kind ? [] : threads,
        words,
        found: new Set(found?.map(({ id }) => id)),
        kind,
        placeId,
      }),
    [show, made, threads, words, found, kind, placeId]
  );

  const names = new Map([
    [NO_BRAND, GENERAL],
    ...places.map(({ id, name }) => [id, name] as const),
  ]);
  const placeName = (id?: string) =>
    places.length > 0 && !placeId && id ? (names.get(id) ?? '') : '';
  const pickLayout = (next: Layout) => {
    setLayout(next);
    localStorage.setItem(LAYOUT_KEY, next);
  };
  const narrowed = !!words || !!kind || !!placeId;

  return (
    <Page
      title="Your library"
      className="b-shelves"
      actions={
        <div className="b-searchbox b-libsearch">
          <Icon name="search" />
          <input
            ref={search}
            value={query}
            placeholder="Search your library"
            aria-label="Search your library"
            disabled={show === 'scheduled'}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
          />
          {!query && <kbd className="b-kbd">Ctrl F</kbd>}
        </div>
      }
    >
      <div className="b-libbar">
        <Tabs
          label="What to show"
          value={show}
          options={SHOWS.map(({ id, label, icon }) => ({ value: id, label, icon }))}
          onChange={(next) =>
            setParams(next === 'recents' ? {} : { show: next }, { replace: true })
          }
        />
        <span className="b-grow" />
        {show !== 'scheduled' && (
          <>
            {show !== 'chats' && (
              <MoreMenu
                label="Type"
                button={
                  <button type="button" className={cn('b-sieve', kind && 'b-on')}>
                    {kind ? KINDS[kind] : 'Type'}
                    <Icon name="down" className="b-s" />
                  </button>
                }
                items={[
                  {
                    icon: kind ? 'library' : 'check',
                    label: 'All types',
                    onSelect: () => setKind(null),
                  },
                  ...(Object.keys(KINDS) as MadeKind[]).map((id): MenuItem => ({
                    icon: kind === id ? 'check' : 'file',
                    label: KINDS[id],
                    onSelect: () => setKind(id),
                  })),
                ]}
              />
            )}
            {places.length > 0 && (
              <MoreMenu
                label="Brand or project"
                button={
                  <button type="button" className={cn('b-sieve', placeId && 'b-on')}>
                    {placeId ? names.get(placeId) : 'All brands'}
                    <Icon name="down" className="b-s" />
                  </button>
                }
                items={[
                  {
                    icon: placeId ? 'brand' : 'check',
                    label: 'All brands',
                    onSelect: () => setPlaceId(null),
                  },
                  ...places.map((place): MenuItem => ({
                    icon: placeId === place.id ? 'check' : 'brand' in place ? 'projects' : 'brand',
                    label: place.name,
                    onSelect: () => setPlaceId(place.id),
                  })),
                  {
                    icon: placeId === NO_BRAND ? 'check' : 'chat',
                    label: GENERAL,
                    onSelect: () => setPlaceId(NO_BRAND),
                  },
                ]}
              />
            )}
            <div className="b-layouts" role="group" aria-label="Layout">
              <IconBtn
                icon="grid"
                label="Cards"
                aria-pressed={layout === 'grid'}
                className="b-sm"
                onClick={() => pickLayout('grid')}
              />
              <IconBtn
                icon="list"
                label="List"
                aria-pressed={layout === 'list'}
                className="b-sm"
                onClick={() => pickLayout('list')}
              />
            </div>
          </>
        )}
        <MoreMenu
          label="New"
          button={
            <Btn look="primary">
              New
              <Icon name="down" className="b-s" />
            </Btn>
          }
          items={[
            { icon: 'edit', label: 'Chat', onSelect: () => navigate('/pair') },
            { icon: 'projects', label: 'Project', onSelect: () => setAdding(true) },
            ...MAKEABLE.slice(0, 7).map((item, index): MenuItem => ({
              icon: item.icon,
              label: item.label,
              apart: index === 0,
              onSelect: () => make(item),
            })),
          ]}
        />
      </div>

      {show === 'scheduled' ? (
        <ScheduledTab wishes={false} />
      ) : (
        <>
          {show !== 'chats' && !narrowed && <MakeRow />}
          {items.length > 0 && (
            <Items key={`${show} ${layout}`} items={items} layout={layout} placeName={placeName} />
          )}
          {items.length === 0 && !loading && (
            <p className="b-none">
              {narrowed
                ? 'Nothing here matches. Try other words or another filter.'
                : show === 'chats'
                  ? 'Your chats show here once you start one.'
                  : 'What your agents make for you shows here.'}
            </p>
          )}
        </>
      )}
      {adding && <ProjectSheet onClose={() => setAdding(false)} onDone={() => navigate('/')} />}
    </Page>
  );
}
