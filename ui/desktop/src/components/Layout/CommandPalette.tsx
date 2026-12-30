import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { InstalledPlugin } from '../../brandy/api';
import { useTheme } from '../../contexts/ThemeContext';
import { iconOf } from '../brandy/projects/icons';
import { inLibrary, type LibraryItem } from '../brandy/library/items';
import { useOpenItem } from '../brandy/library/useOpenItem';
import { askForSchedule } from '../brandy/space/ask';
import { GENERAL } from '../brandy/space/general';
import { useHere } from '../brandy/space/here';
import { toBrowser } from '../brandy/browser/browser';
import { toTerminal } from '../brandy/terminal/terminals';
import { useMade, type MadeKind } from '../brandy/space/made';
import { showTab, type PanelTab } from '../brandy/space/panel';
import { useEveryThread } from '../brandy/threads/useThreads';
import { useAgents } from '../brandy/useAgents';
import { openApps } from '../brandy/apps/apps';
import { BUDDY_PATH } from '../brandy/assistant';
import { openGuide } from '../brandy/guide';
import { writeToUs } from '../brandy/mail';
import type { IconName } from '../brandy/marks';
import { Face, Icon, Sheet, Spark } from '../brandy/ui';
import { openPlace, useWorkflows } from '../brandy/workflows/store';
import { SETTINGS_SECTIONS } from '../settings/sections';
import { SETUP_PAGES, WORK_PAGES } from './pages';
import { useKept } from '../brandy/kept';

interface Hit {
  id: string;
  label: string;
  kind: string;
  mark: ReactNode;
  words?: string;
  go: () => void;
}

const MAX_HITS = 8;
const RECENT = 5;
const KIND_ICONS: Record<MadeKind, IconName> = {
  document: 'file',
  sheet: 'grid',
  image: 'image',
  video: 'play',
  page: 'globe',
  code: 'code',
};
const NONE: ReadonlySet<string> = new Set();

const TABS: { tab: PanelTab; label: string; icon: IconName; words: string }[] = [
  { tab: 'threads', label: 'Threads', icon: 'threads', words: 'jobs history artifacts' },
  { tab: 'context', label: 'Context', icon: 'folder', words: 'files folders instructions pinned' },
  { tab: 'scheduled', label: 'Scheduled', icon: 'automations', words: 'automations calendar' },
  { tab: 'reminders', label: 'Reminders', icon: 'bell', words: 'remind me later alarm' },
];

const matches = (hit: Hit, query: string): boolean => {
  const text = `${hit.label} ${hit.kind} ${hit.words ?? ''}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
};

const rank = (hit: Hit, query: string): number => {
  const at = hit.label.toLowerCase().indexOf(query.toLowerCase());
  return at === 0 ? 0 : at > 0 ? 1 : 2;
};

/** Search over everything in the app. What finds nothing becomes a thread for Brandy. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const workflows = useWorkflows();
  const { agents } = useAgents();
  const { places, placeId } = useHere();
  const made = useMade();
  const { threads } = useEveryThread();
  const [plugins, setPlugins] = useKept<InstalledPlugin[] | null>('plugins', null);
  const { resolvedTheme, setUserThemePreference } = useTheme();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    void window.electron.brandy.plugins.list().then(setPlugins, () => {});
  }, [setPlugins]);

  const library = useMemo(
    () => inLibrary({ made, threads, words: '', found: NONE, kind: null, placeId: null }),
    [made, threads]
  );
  const openItem = useOpenItem(library);

  const all = useMemo<Hit[]>(() => {
    const nameOf = ({ made: file, thread }: LibraryItem) =>
      places.find(({ id }) => id === (file?.placeId ?? thread?.placeId))?.name ?? GENERAL;
    const dark = resolvedTheme === 'dark';
    return [
      {
        id: 'new-thread',
        label: 'New chat',
        kind: 'Action',
        mark: <Icon name="edit" />,
        words: 'start job thread',
        go: () => navigate('/pair', { state: { general: true } }),
      },
      ...TABS.map(({ tab, label, icon, words }) => ({
        id: tab,
        label,
        kind: 'Page',
        mark: <Icon name={icon} />,
        words,
        go: () => {
          showTab(tab);
          navigate('/');
        },
      })),
      {
        id: 'terminal',
        label: 'Terminal',
        kind: 'Action',
        mark: <Icon name="terminal" />,
        words: 'command line shell powershell console run',
        go: () => {
          navigate('/');
          void toTerminal(placeId);
        },
      },
      {
        id: 'browser',
        label: 'Browser',
        kind: 'Action',
        mark: <Icon name="globe" />,
        words: 'web site page internet tab open sign in',
        go: () => {
          navigate('/');
          void toBrowser();
        },
      },
      {
        id: 'apps',
        label: 'Apps and extensions',
        kind: 'Page',
        mark: <Icon name="devices" />,
        words: 'chrome terminal vs code install buddy',
        go: openApps,
      },
      {
        id: 'buddy',
        label: 'Buddy',
        kind: 'Page',
        mark: <Icon name="buddy" />,
        words: 'assistant helper plan day decide',
        go: () => navigate(BUDDY_PATH),
      },
      {
        id: 'chats',
        label: GENERAL,
        kind: 'Page',
        mark: <Icon name="chat" />,
        words: 'no brand history',
        go: () => navigate('/chats'),
      },
      ...[...WORK_PAGES, ...SETUP_PAGES].map((page) => ({
        id: page.path,
        label: page.label,
        kind: 'Page',
        mark: <Icon name={page.icon} />,
        go: () => navigate(page.path),
      })),
      ...workflows.map((workflow) => ({
        id: workflow.id,
        label: workflow.name,
        kind: 'Workflow',
        mark: <Icon name="workflows" />,
        words: workflow.description,
        go: () => navigate('/workflows', { state: { open: workflow.id } }),
      })),
      ...agents.map((agent) => ({
        id: agent.path,
        label: agent.name,
        kind: 'Agent',
        mark: <Face agent={agent.name} className="b-xs" />,
        words: agent.description,
        go: () => navigate('/pair', { state: { agent: agent.name } }),
      })),
      ...library.map((item) => ({
        id: item.id,
        label: item.title,
        kind: item.made ? 'File' : 'Chat',
        mark: item.made ? (
          <Icon name={KIND_ICONS[item.made.kind]} />
        ) : (
          <Face agent={item.thread!.agent} className="b-xs" />
        ),
        words: nameOf(item),
        go: () => void openItem(item),
      })),
      ...(plugins ?? []).map(({ name, description }) => ({
        id: `plugin-${name}`,
        label: name,
        kind: 'Plugin',
        mark: <Icon name="plug" />,
        words: description,
        go: () => navigate(`/plugins/plugin/${encodeURIComponent(name)}`),
      })),
      ...SETTINGS_SECTIONS.map((section) => ({
        id: `settings-${section.id}`,
        label: section.label,
        kind: 'Setting',
        mark: <Icon name="settings" />,
        words: section.words,
        go: () => navigate(`/settings?section=${section.id}`),
      })),
      ...places.map((place) => ({
        id: place.id,
        label: place.name,
        kind: 'brand' in place ? 'Project' : 'Brand',
        mark: <Icon name={'brand' in place ? iconOf(place) : 'brand'} />,
        words: 'brand' in place ? place.goal : 'switch',
        go: () => void openPlace(place.id).then(() => navigate('/')),
      })),
      {
        id: 'new-workflow',
        label: 'Build a workflow',
        kind: 'Action',
        mark: <Icon name="plus" />,
        words: 'new create',
        go: () => navigate('/workflows/edit'),
      },
      {
        id: 'new-skill',
        label: 'Create a skill',
        kind: 'Action',
        mark: <Icon name="plus" />,
        words: 'new teach upload',
        go: () => navigate('/skills/edit'),
      },
      {
        id: 'new-schedule',
        label: 'Put something on a schedule',
        kind: 'Action',
        mark: <Icon name="plus" />,
        words: 'new create automation',
        go: () => {
          askForSchedule();
          navigate('/');
        },
      },
      {
        id: 'guide',
        label: 'Open the guide',
        kind: 'Action',
        mark: <Icon name="book" />,
        words: 'help how to use manual documentation docs tutorial start learn steps',
        go: openGuide,
      },
      {
        id: 'help',
        label: 'Get help or send feedback',
        kind: 'Action',
        mark: <Icon name="mail" />,
        words: 'support contact problem bug idea question email report',
        go: () => writeToUs(),
      },
      {
        id: 'theme',
        label: dark ? 'Use the light look' : 'Use the dark look',
        kind: 'Action',
        mark: <Icon name="settings" />,
        words: 'theme mode',
        go: () => setUserThemePreference(dark ? 'light' : 'dark'),
      },
    ];
  }, [
    agents,
    library,
    navigate,
    openItem,
    placeId,
    places,
    plugins,
    resolvedTheme,
    setUserThemePreference,
    workflows,
  ]);

  const text = query.trim();
  const hits = text
    ? all
        .filter((hit) => matches(hit, text))
        .sort((a, b) => rank(a, text) - rank(b, text))
        .slice(0, MAX_HITS)
    : [
        all[0],
        ...all.filter(({ kind }) => kind === 'File' || kind === 'Chat').slice(0, RECENT),
        ...all.filter(({ kind }) => kind === 'Page'),
      ].slice(0, MAX_HITS);

  const job: Hit = {
    id: 'job',
    label: `Give Brandy the job “${text}”`,
    kind: 'New thread',
    mark: <Spark />,
    go: () => navigate('/pair', { state: { draft: text } }),
  };
  const shown = text ? [...hits, job] : hits;
  const selected = Math.min(at, shown.length - 1);

  const run = (hit: Hit) => {
    onClose();
    hit.go();
  };

  useEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setAt((selected + step + shown.length) % shown.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(shown[selected]);
    }
  };

  return (
    <Sheet label="Search" size="top" onClose={onClose}>
      <div className="b-find-in">
        <Icon name="search" />
        <input
          data-first
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search or start anything"
          aria-label="Search or start anything"
          role="combobox"
          aria-expanded="true"
          aria-controls="b-find-hits"
          aria-activedescendant={`b-hit-${selected}`}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <ul ref={list} id="b-find-hits" className="b-hits" role="listbox" aria-label="Results">
        {shown.map((hit, index) => (
          <li key={`${hit.kind}-${hit.id}`} role="presentation">
            <button
              type="button"
              id={`b-hit-${index}`}
              role="option"
              aria-selected={index === selected}
              tabIndex={-1}
              onMouseMove={() => setAt(index)}
              onClick={() => run(hit)}
            >
              {hit.mark}
              <span>{hit.label}</span>
              <small>{hit.kind}</small>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
