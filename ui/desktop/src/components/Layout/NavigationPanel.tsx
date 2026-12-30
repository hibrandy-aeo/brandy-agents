import { Fragment } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Brand } from '../../brandy/api';
import { brandOfProject } from '../../brandy/projects';
import { cn } from '../../utils';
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
import { useBrandNews, type BrandNews } from '../brandy/threads/needs';
import { StateMark } from '../brandy/threads/StateMark';
import { useEveryThread, type ThreadItem } from '../brandy/threads/useThreads';
import { Icon, IconBtn, Logo } from '../brandy/ui';
import { UpdateRow } from '../brandy/updates/UpdateRow';
import { NO_BRAND, openPlace, useBrands, useProjects } from '../brandy/workflows/store';
import { useModelAndProvider } from '../ModelAndProviderContext';
import { isCurrent, SETUP_PAGES, WORK_PAGES, type PageLink } from './pages';

const RECENTS = 14;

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
  const { pathname } = useLocation();
  const { placeId } = useHere();
  const here = placeId === id && (pathname === '/' || pathname === '/pair');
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
  const wanted = inOrder(projects, 'opened').filter(
    ({ id, pinned }) => pinned || id === open?.id || news.has(id)
  );
  const rows = (brand?: Brand) =>
    wanted
      .filter((project) => brandOfProject(project, brands)?.id === brand?.id)
      .map((project) => (
        <PlaceRow
          key={project.id}
          id={project.id}
          name={project.name}
          icon={iconOf(project)}
          news={news.get(project.id)}
        />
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
          {rows(brand)}
        </Fragment>
      ))}
    </>
  );
}

const SHOWN_STATES = new Set(['working', 'waiting', 'review']);

function RecentRow({ thread }: { thread: ThreadItem }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { placeId } = useHere();
  const path = threadPath(thread.id);

  const open = async () => {
    if (thread.placeId && thread.placeId !== placeId) await openPlace(thread.placeId);
    navigate(path);
  };

  return (
    <button
      type="button"
      className="b-nav b-thin"
      title={thread.title}
      aria-current={`${pathname}${search}` === path ? 'page' : undefined}
      onClick={() => void open()}
    >
      <span>{thread.title}</span>
      {SHOWN_STATES.has(thread.group) && <StateMark state={thread.group} />}
    </button>
  );
}

/** The newest threads of all brands and projects. */
function Recents() {
  const { threads } = useEveryThread();
  if (threads.length === 0) return null;
  return (
    <>
      <div className="b-side-h">Recents</div>
      {threads.slice(0, RECENTS).map((thread) => (
        <RecentRow key={thread.id} thread={thread} />
      ))}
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

  return (
    <nav className="b-side" aria-label="Main">
      <button type="button" className="b-brand" onClick={() => navigate('/')}>
        <Logo />
        <span>Brandy Agents</span>
      </button>
      <button type="button" className="b-nav" onClick={() => navigate('/pair')}>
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
        <Recents />
      </div>

      <div className="b-side-foot">
        {SETUP_PAGES.map((page) => (
          <PageRow key={page.path} page={page} />
        ))}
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
        <UpdateRow />
        <ModelRow />
      </div>
    </nav>
  );
}
