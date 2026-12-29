import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { InstalledPlugin, Market, MarketPlugin } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import type { ExtensionConfig } from '../../../types/extensions';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig, type FixedExtensionEntry } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { listSkills, skillWords, type Skill } from '../skills/skills';
import { SkillsPane } from '../skills/SkillsPane';
import { skillTitle } from '../skills/title';
import { connectionLogo, ToolLogo, toolLogo } from '../ToolLogo';
import { AddOwnSheet } from '../tools/AddOwnSheet';
import { BuiltInTab } from '../tools/BuiltInTab';
import { FIRST_PICKS, GROUPS, TOOLS, type Tool } from '../tools/catalog';
import { Reconnect, useSignedOut } from '../tools/signedOut';
import { fromLink, fromTool, isConnection, toolNamed, type Connectable } from '../tools/connect';
import { ConnectSheet } from '../tools/ConnectSheet';
import { PluginSheet, type PluginSource } from '../tools/PluginSheet';
import { MoreMenu } from '../menu';
import type { IconName } from '../marks';
import { Btn, Choice, Confirm, Icon, IconBtn, Page, Problem, Toggle } from '../ui';
import { AddMarket } from './AddMarket';
import { CreatePlugin, type Written } from './CreatePlugin';
import { DescribePlugin } from './DescribePlugin';
import { connectorPath, lineOf, listed, pluginPath, toolOf, waitingIn } from './facts';
import { PublicList } from './PublicList';
import { SecondAccount } from './SecondAccount';
import { useMarkets, usePlugins } from './usePlugins';
import { useKept } from '../kept';

type Show = 'all' | 'connectors' | 'skills';
type Adding = 'own' | 'account' | 'create' | 'describe' | 'market' | null;

const SHOWS: { value: Show; label: string; icon: IconName }[] = [
  { value: 'all', label: 'All', icon: 'tools' },
  { value: 'connectors', label: 'Connectors', icon: 'plug' },
  { value: 'skills', label: 'Skills', icon: 'book' },
];

const POPULAR = [
  ...FIRST_PICKS,
  'Slack',
  'Klaviyo',
  'Ahrefs',
  'Webflow',
  'Google Analytics',
  'Meta Ads',
  'Figma',
];
const FIRST_ROWS = 4;
const FIRST_TILES = 10;

/** From here on, reading every tool costs a model noticeable time in each job. */
const MANY = 6;

export interface Tile {
  key: string;
  name: string;
  words: string;
  by: string;
  logo?: string;
  open: () => void;
  /** Straight to connecting or adding it, without reading about it first. */
  add?: () => void;
}

export function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <ul className="b-tiles">
      {tiles.map(({ key, name, words, by, logo, open, add }) => (
        <li key={key}>
          <button type="button" onClick={open}>
            <ToolLogo name={name} picture={logo} />
            <span>
              <b>{name}</b>
              <span>{words}</span>
              <small>{by}</small>
            </span>
          </button>
          {add && <IconBtn icon="plus" label={`Add ${name}`} className="b-plus" onClick={add} />}
        </li>
      ))}
    </ul>
  );
}

function Section({
  title,
  onAll,
  children,
}: {
  title: string;
  onAll?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="b-shelved">
      <div className="b-shelf-h">
        <h2 className="b-h2">{title}</h2>
        {onAll && (
          <button type="button" className="b-all" onClick={onAll}>
            Show all
            <Icon name="right" />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function ConnectorRow({ entry }: { entry: FixedExtensionEntry }) {
  const navigate = useNavigate();
  const { setExtensionEnabled } = useConfig();
  const tool = toolOf(entry);
  const limited = entry.available_tools?.length;
  const ended = useSignedOut().includes(entry.name);
  return (
    <li>
      <button
        type="button"
        className="b-row-main"
        onClick={() => navigate(connectorPath(entry.name))}
      >
        <ToolLogo name={entry.name} picture={connectionLogo(entry)} />
        <span>
          <b>{entry.name}</b>
          <small>
            {ended
              ? 'The sign-in ended'
              : limited
                ? `Connector, agents may use ${limited} of its tools`
                : `Connector${tool ? `, ${tool.group}` : ''}`}
          </small>
        </span>
      </button>
      {ended && <Reconnect entry={entry} />}
      <Toggle
        label={entry.name}
        on={entry.enabled}
        onChange={(enabled) =>
          void setExtensionEnabled(entry.configKey ?? nameToKey(entry.name), enabled).catch((e) =>
            toastError({
              title: `Could not change ${entry.name}`,
              msg: errorMessage(e, 'Try again.'),
            })
          )
        }
      />
    </li>
  );
}

function PluginRow({
  plugin,
  waiting,
  onRemove,
  onEdit,
}: {
  plugin: InstalledPlugin;
  waiting: number;
  onRemove: () => void;
  onEdit: () => void;
}) {
  const navigate = useNavigate();
  const open = () => navigate(pluginPath(plugin.name));
  return (
    <li>
      <button type="button" className="b-row-main" onClick={open}>
        <ToolLogo name={plugin.name} />
        <span>
          <b>{skillTitle(plugin.name)}</b>
          <small>{lineOf(plugin)}</small>
        </span>
      </button>
      {waiting > 0 && <Btn onClick={open}>Finish setup</Btn>}
      <MoreMenu
        label={`More for ${plugin.name}`}
        items={[
          ...(plugin.own ? [{ icon: 'edit' as const, label: 'Edit', onSelect: onEdit }] : []),
          { icon: 'info', label: 'What is in it', onSelect: open },
          { icon: 'bin', label: 'Remove', onSelect: onRemove },
        ]}
      />
    </li>
  );
}

export default function PluginsView() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const wants = state as {
    query?: string;
    deepLinkConfig?: ExtensionConfig;
    showEnvVars?: boolean;
    edit?: string;
  } | null;
  const show = SHOWS.find(({ value }) => value === params.get('show'))?.value ?? 'all';
  const [query, setQuery] = useState(wants?.query ?? '');
  const [group, setGroup] = useState('');
  const [everything, setEverything] = useState(false);
  const [adding, setAdding] = useState<Adding>(null);
  const [picked, setPicked] = useState<Connectable | null>(null);
  const [source, setSource] = useState<PluginSource | null>(null);
  const [writing, setWriting] = useState<Written | null>(null);
  const [removing, setRemoving] = useState<InstalledPlugin | null>(null);
  const [skills, setSkills] = useKept<Skill[] | null>('skills', null);
  const mySkills = useMemo(
    () => (skills ?? []).filter((skill) => skill.origin === 'mine'),
    [skills]
  );
  const { extensionsList } = useConfig();
  const { plugins, error, load, remove } = usePlugins();
  const { markets, load: loadMarkets } = useMarkets();

  useEffect(() => {
    if (wants?.query !== undefined) setQuery(wants.query);
    if (wants?.deepLinkConfig && wants.showEnvVars) setPicked(fromLink(wants.deepLinkConfig));
    if (wants?.edit) void editPlugin(wants.edit);
  }, [wants]);

  useEffect(() => {
    listSkills()
      .then(setSkills)
      .catch((e) => console.warn('[Brandy] Could not read the skills:', e));
  }, [plugins, setSkills]);

  const setShow = (next: Show) =>
    setParams(next === 'all' ? {} : { show: next }, { replace: true, state: null });

  async function editPlugin(name: string) {
    try {
      const [files, all] = await Promise.all([
        window.electron.brandy.plugins.files(name),
        window.electron.brandy.plugins.list(),
      ]);
      const plugin = all.find((entry) => entry.name === name);
      if (!plugin) return;
      setWriting({
        name: skillTitle(plugin.name),
        description: plugin.description,
        files: files
          .filter((file) => !file.path.startsWith('.claude-plugin/'))
          .flatMap(({ path, text }) => (text === null ? [] : [{ path, text }])),
        before: plugin.name,
      });
      setAdding('create');
    } catch (e) {
      toastError({ title: 'Could not open this plugin', msg: errorMessage(e, 'Try again.') });
    }
  }

  const text = query.trim();
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (value: string) => words.every((word) => value.toLowerCase().includes(word));

  const connections = useMemo(() => extensionsList.filter(isConnection), [extensionsList]);
  const taken = new Set(connections.map((entry) => nameToKey(entry.name)));
  const free = TOOLS.filter((tool) => !taken.has(nameToKey(tool.name)));

  const shownConnections = connections.filter((entry) => {
    const tool = toolOf(entry);
    if (group && tool?.group !== group) return false;
    return matches(`${entry.name} ${entry.description ?? ''} ${tool?.group ?? ''}`);
  });
  const shownPlugins = group
    ? []
    : (plugins ?? []).filter((plugin) =>
        matches(`${plugin.name} ${plugin.description} ${plugin.source}`)
      );
  const shownSkills =
    group || show === 'connectors'
      ? []
      : mySkills.filter((skill) =>
          matches(`${skillTitle(skill.name)} ${skill.name} ${skill.description}`)
        );

  const rows: { key: string; name: string; node: ReactNode }[] = [
    ...shownPlugins
      .map((plugin) => ({ plugin, waiting: waitingIn(plugin, extensionsList).length }))
      .filter(({ plugin }) => show === 'all' || plugin.servers.length > 0)
      .sort((a, b) => b.waiting - a.waiting)
      .map(({ plugin, waiting }) => ({
        key: `plugin-${plugin.name}`,
        name: skillTitle(plugin.name),
        node: (
          <PluginRow
            key={`plugin-${plugin.name}`}
            plugin={plugin}
            waiting={waiting}
            onRemove={() => setRemoving(plugin)}
            onEdit={() => void editPlugin(plugin.name)}
          />
        ),
      })),
    ...shownConnections.map((entry) => ({
      key: `connector-${entry.name}`,
      name: entry.name,
      node: <ConnectorRow key={`connector-${entry.name}`} entry={entry} />,
    })),
    ...shownSkills.map((skill) => ({
      key: `skill-${skill.name}`,
      name: skillTitle(skill.name),
      node: (
        <li key={`skill-${skill.name}`}>
          <button
            type="button"
            className="b-row-main"
            onClick={() => navigate('/plugins?show=skills', { state: { open: skill.name } })}
          >
            <span className="b-mono" aria-hidden="true">
              <Icon name="book" />
            </span>
            <span>
              <b>{skillTitle(skill.name)}</b>
              <small>Skill, {skillWords(skill)}</small>
            </span>
          </button>
          <IconBtn
            icon="edit"
            label={`Edit ${skillTitle(skill.name)}`}
            onClick={() => navigate('/skills/edit', { state: { name: skill.name } })}
          />
        </li>
      ),
    })),
  ];
  const fits = everything || !!text || rows.length <= FIRST_ROWS + 1;
  const visible = fits ? rows : rows.slice(0, FIRST_ROWS);
  const rest = rows.slice(visible.length);
  const on = connections.filter((entry) => entry.enabled).length;

  const tileOf = (tool: Tool): Tile => ({
    key: tool.name,
    name: tool.name,
    words: tool.words,
    by: tool.through ? `Connector, through ${tool.through}` : `Connector, ${tool.group}`,
    logo: toolLogo(tool),
    open: () => navigate(connectorPath(tool.name)),
    add: () => setPicked(fromTool(tool)),
  });
  const marketTile =
    (market: Market) =>
    (plugin: MarketPlugin): Tile => ({
      key: `${market.source}-${plugin.name}`,
      name: skillTitle(plugin.name),
      words: plugin.description,
      by: `Plugin by ${plugin.author}`,
      open: () => setSource({ source: plugin.source, only: plugin.only }),
      add: () => setSource({ source: plugin.source, only: plugin.only }),
    });

  const has = new Set((plugins ?? []).map((plugin) => plugin.name));
  const shownMarkets = markets
    .map((market) => ({
      market,
      found: market.plugins.filter(
        (plugin) => !has.has(plugin.name) && matches(`${plugin.name} ${plugin.description}`)
      ),
    }))
    .filter(({ found }) => !group && found.length > 0);

  // Names first: someone who types "Notion" wants Notion, not everything that mentions it.
  const foundTools = free
    .filter((tool) => !group || tool.group === group)
    .filter((tool) => matches(`${tool.name} ${tool.words} ${tool.group}`))
    .sort((a, b) => Number(matches(b.name)) - Number(matches(a.name)));
  const popular = POPULAR.map(toolNamed).filter(
    (tool): tool is Tool => !!tool && !taken.has(nameToKey(tool.name))
  );
  const nothing =
    !!text && rows.length + foundTools.length + shownMarkets.length === 0 && plugins !== null;

  const connect = (item: Connectable) => {
    setAdding(null);
    setSource(null);
    setPicked(item);
  };

  return (
    <Page
      title="Plugins"
      description="What your agents can reach and what they know how to do."
      className="b-shelves"
    >
      <div className="b-plugbar">
        <div className="b-searchbox">
          <Icon name="search" />
          <input
            value={query}
            aria-label="Search plugins"
            placeholder="Search, or say what you need"
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <IconBtn
              icon="x"
              label="Clear the search"
              className="b-sm"
              onClick={() => setQuery('')}
            />
          )}
        </div>
        <Choice label="Show" value={show} options={SHOWS} onChange={setShow} />
        {show !== 'skills' && (
          <MoreMenu
            label="Filter by kind of work"
            button={
              <IconBtn
                icon="filter"
                label="Filter by kind of work"
                className={group ? 'b-on' : undefined}
              />
            }
            items={['', ...GROUPS].map((name) => ({
              icon: name === group ? ('check' as const) : ('filter' as const),
              label: name || 'Every kind of work',
              onSelect: () => setGroup(name),
            }))}
          />
        )}
        <MoreMenu
          label="Add"
          button={
            <Btn look="primary" icon="plus">
              Add
            </Btn>
          }
          items={[
            { icon: 'up', label: 'Upload plugin', onSelect: () => navigate('/plugins/upload') },
            { icon: 'plug', label: 'Add custom connector', onSelect: () => setAdding('own') },
            {
              icon: 'agents',
              label: 'Add another account',
              disabled: !connections.some((entry) => toolOf(entry)),
              onSelect: () => setAdding('account'),
            },
            {
              icon: 'plus',
              label: 'Create a plugin',
              apart: true,
              onSelect: () => {
                setWriting(null);
                setAdding('create');
              },
            },
            { icon: 'edit', label: 'Create with Brandy', onSelect: () => setAdding('describe') },
            {
              icon: 'globe',
              label: 'Add marketplace',
              apart: true,
              onSelect: () => setAdding('market'),
            },
          ]}
        />
      </div>

      {group && show !== 'skills' && (
        <p className="b-filtered">
          <span>{group}</span>
          <button type="button" className="b-link" onClick={() => setGroup('')}>
            Show every kind of work
          </button>
        </p>
      )}
      {error && <Problem onRetry={() => void load()}>{error}</Problem>}

      {show === 'skills' ? (
        <SkillsPane query={text} />
      ) : (
        <>
          {rows.length > 0 && (
            <Section title={show === 'all' ? 'Your plugins' : 'Your connectors'}>
              <ul className="b-plugrows">{visible.map(({ node }) => node)}</ul>
              {rest.length > 0 && (
                <button type="button" className="b-andmore" onClick={() => setEverything(true)}>
                  {rest.length > 3
                    ? `${rest
                        .slice(0, 3)
                        .map(({ name }) => name)
                        .join(', ')} and ${rest.length - 3} more`
                    : listed(rest.map(({ name }) => name))}
                </button>
              )}
              {on >= MANY && (
                <p className="b-note">
                  {on} connectors are on. Turn off the ones this week’s work doesn’t need, and every
                  chat starts faster.
                </p>
              )}
            </Section>
          )}

          {show === 'all' && !text && !group && (
            <Section title="Popular" onAll={() => setShow('connectors')}>
              <Tiles tiles={popular.slice(0, FIRST_TILES).map(tileOf)} />
            </Section>
          )}

          {(show === 'connectors' || text || group) &&
            (text || group ? (
              foundTools.length > 0 && (
                <Section title={rows.length > 0 ? 'Not connected yet' : 'Connectors'}>
                  <Tiles tiles={foundTools.map(tileOf)} />
                </Section>
              )
            ) : (
              <>
                <Section title="On this computer">
                  <BuiltInTab />
                </Section>
                {GROUPS.map((name) => (
                  <Section key={name} title={name}>
                    <Tiles tiles={free.filter((tool) => tool.group === name).map(tileOf)} />
                  </Section>
                ))}
              </>
            ))}

          {(show === 'all' || text) &&
            shownMarkets.map(({ market, found }) => (
              <MarketSection
                key={market.source}
                market={market}
                tiles={found.map(marketTile(market))}
                all={!!text}
                onChanged={loadMarkets}
              />
            ))}

          {nothing && (
            <p className="b-none">
              Nothing here matches “{text}”. Look in the public list below, or use Add custom
              connector.
            </p>
          )}
          {text && <PublicList query={text} onPick={setPicked} />}
          <p className="b-note">
            Each service is run by its own company under its own terms. Names belong to their
            owners.
          </p>
        </>
      )}

      {adding === 'own' && <AddOwnSheet onPick={connect} onClose={() => setAdding(null)} />}
      {adding === 'account' && (
        <SecondAccount connections={connections} onPick={connect} onClose={() => setAdding(null)} />
      )}
      {adding === 'market' && (
        <AddMarket
          markets={markets}
          onAdded={() => {
            setAdding(null);
            setShow('all');
            void loadMarkets();
          }}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'describe' && (
        <DescribePlugin
          onWritten={(written) => {
            setWriting(written);
            setAdding('create');
          }}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'create' && (
        <CreatePlugin
          start={writing}
          onSaved={(plugin) => {
            setAdding(null);
            void load();
            navigate(pluginPath(plugin.name));
          }}
          onClose={() => setAdding(null)}
        />
      )}
      {source && (
        <PluginSheet
          key={`${source.source}-${source.only}`}
          start={source}
          onConnect={connect}
          onAdded={() => void load()}
          onClose={() => setSource(null)}
        />
      )}
      {picked && <ConnectSheet key={picked.name} item={picked} onClose={() => setPicked(null)} />}
      {removing && (
        <Confirm
          title={`Remove ${skillTitle(removing.name)}?`}
          text={
            removing.own
              ? 'You made this plugin, and its files are deleted. This can’t be undone.'
              : 'Its skills and agents go with it. Connectors it brought stay until you remove them.'
          }
          action="Remove plugin"
          onConfirm={() => {
            void remove(removing);
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </Page>
  );
}

function MarketSection({
  market,
  tiles,
  all,
  onChanged,
}: {
  market: Market;
  tiles: Tile[];
  all: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const attempt = async (work: Promise<unknown>) => {
    setBusy(true);
    try {
      await work;
      onChanged();
    } catch (e) {
      toastError({ title: `Could not change ${market.name}`, msg: errorMessage(e, 'Try again.') });
    }
    setBusy(false);
  };
  const shown = open || all ? tiles : tiles.slice(0, 6);
  return (
    <section className="b-shelved">
      <div className="b-shelf-h">
        <h2 className="b-h2">{skillTitle(market.name)}</h2>
        <MoreMenu
          label={`More for ${market.name}`}
          items={[
            {
              icon: 'refresh',
              label: busy ? 'Looking for new plugins' : 'Look for new plugins',
              disabled: busy,
              onSelect: () => void attempt(window.electron.brandy.plugins.addMarket(market.source)),
            },
            {
              icon: 'globe',
              label: 'See it on GitHub',
              onSelect: () =>
                void window.electron.openExternal(`https://github.com/${market.source}`),
            },
            {
              icon: 'bin',
              label: 'Remove this marketplace',
              onSelect: () =>
                void attempt(window.electron.brandy.plugins.removeMarket(market.source)),
            },
          ]}
        />
        {!open && !all && tiles.length > 6 && (
          <button type="button" className="b-all" onClick={() => setOpen(true)}>
            Show all {tiles.length}
            <Icon name="right" />
          </button>
        )}
      </div>
      <Tiles tiles={shown} />
    </section>
  );
}
