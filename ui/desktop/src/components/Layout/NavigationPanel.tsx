import { Fragment } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Brand } from '../../brandy/api';
import { brandOfProject } from '../../brandy/projects';
import { cn } from '../../utils';
import { openApps } from '../brandy/apps/apps';
import { BUDDY_PATH, useAssistantBadge } from '../brandy/assistant';
import { openGuide } from '../brandy/guide';
import { writeToUs } from '../brandy/mail';
import type { IconName } from '../brandy/marks';
import { MoreMenu } from '../brandy/menu';
import { useDownloads } from '../brandy/models/downloads';
import { percentOf } from '../brandy/models/progress';
import { iconOf } from '../brandy/projects/icons';
import { inOrder } from '../brandy/projects/order';
import { useHere } from '../brandy/space/here';
import { threadPath } from '../brandy/space/chat';
import { GENERAL, useIsGeneral } from '../brandy/space/general';
import { useThreadMenu } from '../brandy/space/threadMenu';
import { useBrandNews, type BrandNews } from '../brandy/threads/needs';
import { StateMark } from '../brandy/threads/StateMark';
import { useEveryThread, useThreadsOf, type ThreadItem } from '../brandy/threads/useThreads';
import { Icon, IconBtn, Logo } from '../brandy/ui';
import { UpdateRow } from '../brandy/updates/UpdateRow';
import {
  NO_BRAND,
  openPlace,
  useBrands,
  useProjects,
  useThreadNotes,
} from '../brandy/workflows/store';
import { useModelAndProvider } from '../ModelAndProviderContext';
import { isCurrent, SETUP_PAGES, WORK_PAGES, type PageLink } from './pages';

const RECENTS = 12;
const OF_BRAND = 4;

/** Without a brand, a general chat is the same as any other. */
const toNewChat = ['/pair', { state: { general: true } }] as const;

/** A chat that belongs to no brand is on screen, new or not. */
function useInGeneral(): boolean {
  const { state, search } = useLocation();
  const { brands } = useBrands();
  const isGeneral = useIsGeneral(new URLSearchParams(search).get('resumeSessionId'));
  return isGeneral || (brands.length > 0 && !search && !!state?.general);
}

function PageRow({ page }: { page: PageLink }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <button
      type="button"
      className="b-nav"
      title={page.label}
      aria-current={isCurrent(page, pathname) ? 'page' : undefined}
      onClick={() => navigate(page.path)}
    >
      <Icon name={page.icon} />
      <span>{page.label}</span>
    </button>
  );
}

function BuddyRow() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const need = useAssistantBadge();
  return (
    <button
      type="button"
      className="b-nav"
      aria-current={pathname === BUDDY_PATH ? 'page' : undefined}
      onClick={() => navigate(BUDDY_PATH)}
    >
      <Icon name="buddy" />
      <span>Buddy</span>
      {need > 0 && (
        <i className="b-new b-is-need" role="img" aria-label={`${need} waiting for you`} />
      )}
    </button>
  );
}

/** A brand or one of its projects. */
function PlaceRow({
  id,
  name,
  icon,
  news,
}: {
  id: string;
  name: string;
  /** Of a project. */
  icon?: IconName;
  news?: BrandNews;
}) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { placeId } = useHere();
  const inGeneral = useInGeneral();
  const here =
    placeId === id && !inGeneral && (pathname === '/' || (pathname === '/pair' && !search));
  const waiting = news?.waiting ?? 0;

  const open = async () => {
    await openPlace(id);
    navigate('/');
  };

  return (
    <button
      type="button"
      className={cn('b-nav', icon && 'b-inner')}
      title={name}
      aria-current={here ? 'page' : undefined}
      onClick={() => void open()}
    >
      {icon ? (
        <Icon name={icon} />
      ) : (
        <i className="b-letter" aria-hidden="true">
          {name.charAt(0).toUpperCase()}
        </i>
      )}
      <span>{name}</span>
      {waiting > 0 && (
        <b className="b-count" aria-label={`${waiting} waiting for you`}>
          {waiting > 9 ? '9+' : waiting}
        </b>
      )}
      {waiting === 0 && news?.unread && !here && (
        <i className="b-new" role="img" aria-label="Something new" />
      )}
    </button>
  );
}

/** The brands, each with the projects that are pinned, open or have something for the user. */
function Places() {
  const { brands } = useBrands();
  const { open, projects } = useProjects();
  const news = useBrandNews();
  const { placeId } = useHere();
  const wanted = inOrder(projects, 'opened').filter(
    ({ id, pinned }) => pinned || id === open?.id || news.has(id)
  );
  const rows = (brand?: Brand) =>
    wanted
      .filter((project) => brandOfProject(project, brands)?.id === brand?.id)
      .map((project) => (
        <Fragment key={project.id}>
          <PlaceRow
            id={project.id}
            name={project.name}
            icon={iconOf(project)}
            news={news.get(project.id)}
          />
          {brands.length > 0 && placeId === project.id && <ItsThreads placeId={project.id} />}
        </Fragment>
      ));

  return (
    <>
      {brands.length === 0 && (
        <>
          <PlaceRow id={NO_BRAND} name="My work" news={news.get(NO_BRAND)} />
          {rows()}
        </>
      )}
      {brands.map((brand) => (
        <Fragment key={brand.id}>
          <PlaceRow id={brand.id} name={brand.name} news={news.get(brand.id)} />
          {placeId === brand.id && <ItsThreads placeId={brand.id} />}
          {rows(brand)}
        </Fragment>
      ))}
    </>
  );
}

const SHOWN_STATES = new Set(['working', 'waiting', 'review']);

function RecentRow({ thread, inner }: { thread: ThreadItem; inner?: boolean }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { placeId } = useHere();
  const path = threadPath(thread.id);
  const current = `${pathname}${search}` === path;
  const menu = useThreadMenu(thread, {
    onOpen: (id) => navigate(threadPath(id)),
    onGone: () => {
      if (!current) return;
      if (thread.placeId === NO_BRAND) navigate(...toNewChat);
      else navigate('/');
    },
  });

  const open = async () => {
    if (thread.placeId !== placeId) await openPlace(thread.placeId);
    navigate(path);
  };

  return (
    <div className="b-side-row">
      <button
        type="button"
        className={cn('b-nav b-thin', inner && 'b-under')}
        title={thread.title}
        aria-current={current ? 'page' : undefined}
        onClick={() => void open()}
        onKeyDown={menu.onKeyDown}
      >
        <span>{thread.title}</span>
        {SHOWN_STATES.has(thread.group) && <StateMark state={thread.group} />}
      </button>
      <MoreMenu label={`More for ${thread.title}`} items={menu.items} align="start" />
      {menu.dialogs}
    </div>
  );
}

/** Pinned ones first. What the user has resolved is out of the way. */
function useNewest(threads: ThreadItem[], count: number): ThreadItem[] {
  const notes = useThreadNotes();
  const open = threads.filter(({ group }) => group !== 'resolved');
  return [
    ...open.filter(({ id }) => notes[id]?.pinned),
    ...open.filter(({ id }) => !notes[id]?.pinned),
  ].slice(0, count);
}

/** The newest threads of the brand or project that is open, right below it. */
function ItsThreads({ placeId }: { placeId: string }) {
  const { threads } = useThreadsOf(placeId);
  return useNewest(threads, OF_BRAND).map((thread) => (
    <RecentRow key={thread.id} thread={thread} inner />
  ));
}

function Recents() {
  const { threads } = useEveryThread();
  const newest = useNewest(threads, RECENTS);
  if (newest.length === 0) return null;
  return (
    <>
      <div className="b-side-h">Recents</div>
      {newest.map((thread) => (
        <RecentRow key={thread.id} thread={thread} />
      ))}
    </>
  );
}

/** The chats that have nothing to do with a brand. */
function GeneralChats() {
  const navigate = useNavigate();
  const { threads } = useThreadsOf(NO_BRAND);
  const newest = useNewest(threads, RECENTS);
  return (
    <>
      <div className="b-side-h">
        <button
          type="button"
          className="b-grow"
          title="See all general chats"
          onClick={() => navigate('/chats')}
        >
          {GENERAL}
        </button>
        <IconBtn
          icon="plus"
          label="New general chat"
          className="b-sm"
          onClick={() => navigate(...toNewChat)}
        />
      </div>
      {newest.map((thread) => (
        <RecentRow key={thread.id} thread={thread} />
      ))}
      {threads.length > newest.length && (
        <button type="button" className="b-nav b-thin b-dim" onClick={() => navigate('/chats')}>
          <span>See all</span>
        </button>
      )}
    </>
  );
}

/** Only while there is no model. The message box shows the one in use. */
function ModelRow() {
  const navigate = useNavigate();
  const { currentModel } = useModelAndProvider();
  const coming = useDownloads().find((download) => download.state === 'running');
  if (currentModel) return null;
  return (
    <button
      type="button"
      className="b-engine"
      onClick={() => navigate(`/settings?section=${coming ? 'local' : 'models'}`)}
    >
      <Icon name="download" />
      <span>
        <b>{coming ? coming.name : 'No AI model yet'}</b>
        <small>{coming ? `${percentOf(coming)}% downloaded` : 'Choose one to start'}</small>
      </span>
    </button>
  );
}

export function Navigation({ onFind }: { onFind: () => void }) {
  const navigate = useNavigate();
  const { brands } = useBrands();
  const { pathname, search } = useLocation();
  const newChat = useInGeneral() && pathname === '/pair' && !search;

  return (
    <nav className="b-side" aria-label="Main">
      <button type="button" className="b-brand" onClick={() => navigate('/')}>
        <Logo />
        <span>Brandy Agents</span>
      </button>
      <button
        type="button"
        className="b-nav"
        aria-current={newChat ? 'page' : undefined}
        onClick={() => navigate(...toNewChat)}
      >
        <Icon name="plus" />
        <span>New chat</span>
      </button>
      <button type="button" className="b-nav" title="Search" onClick={onFind}>
        <Icon name="search" />
        <span>Search</span>
        <kbd>{window.electron.platform === 'darwin' ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      {WORK_PAGES.map((page) => (
        <PageRow key={page.path} page={page} />
      ))}

      <BuddyRow />

      <div className="b-recent">
        <div className="b-side-h">
          <span className="b-grow">Brands</span>
          <IconBtn
            icon="plus"
            label="Add a brand"
            className="b-sm"
            onClick={() => navigate('/brand', { state: { add: true } })}
          />
        </div>
        <Places />
        {brands.length > 0 ? <GeneralChats /> : <Recents />}
      </div>

      <div className="b-side-foot">
        {SETUP_PAGES.map((page) => (
          <PageRow key={page.path} page={page} />
        ))}
        <div className="b-foot-row">
          <MoreMenu
            label="Help and feedback"
            align="start"
            side="top"
            button={
              <button type="button" className="b-nav">
                <Icon name="help" />
                <span>Help and feedback</span>
              </button>
            }
            items={[
              { icon: 'book', label: 'Guide', onSelect: openGuide },
              { icon: 'mail', label: 'Write to us', onSelect: () => writeToUs() },
            ]}
          />
          <IconBtn icon="devices" label="Apps and extensions" onClick={openApps} />
        </div>
        <UpdateRow />
        <ModelRow />
      </div>
    </nav>
  );
}
