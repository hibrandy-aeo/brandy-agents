import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { InstalledPlugin, PluginFile, PluginPart } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import MarkdownContent from '../../MarkdownContent';
import { MoreMenu } from '../menu';
import { withSkill } from '../skills/skills';
import { skillTitle } from '../skills/title';
import { ToolLogo } from '../ToolLogo';
import { fromServer, type Connectable } from '../tools/connect';
import { ConnectSheet } from '../tools/ConnectSheet';
import { PluginSheet } from '../tools/PluginSheet';
import { Btn, Confirm, Icon, Problem, Tabs } from '../ui';
import { Detail, Fact } from './Detail';
import { connectorPath, hostOf, known, lineOf, listed, sourceInWords } from './facts';
import { usePlugins } from './usePlugins';

const FIRST_PARTS = 6;

function Parts({
  title,
  parts,
  onUse,
}: {
  title: string;
  parts: PluginPart[];
  onUse?: (name: string) => void;
}) {
  const [all, setAll] = useState(false);
  if (parts.length === 0) return null;
  return (
    <section>
      <h2 className="b-h2">{title}</h2>
      <ul className="b-parts">
        {(all ? parts : parts.slice(0, FIRST_PARTS)).map((part, index) => (
          <li key={`${part.name}-${index}`}>
            <details>
              <summary>
                <b>{skillTitle(part.name)}</b>
                {part.description && <span>{part.description}</span>}
                <Icon name="down" />
              </summary>
              {part.description && <p>{part.description}</p>}
              {onUse && (
                <button type="button" className="b-link" onClick={() => onUse(part.name)}>
                  Use it in a new chat
                </button>
              )}
            </details>
          </li>
        ))}
      </ul>
      {!all && parts.length > FIRST_PARTS && (
        <button type="button" className="b-link" onClick={() => setAll(true)}>
          Show all {parts.length}
        </button>
      )}
    </section>
  );
}

function Files({ name }: { name: string }) {
  const [files, setFiles] = useState<PluginFile[] | null>(null);
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    window.electron.brandy.plugins
      .files(name)
      .then((all) => {
        const found = all.filter((file) => !file.path.startsWith('.claude-plugin/'));
        setFiles(found);
        setOpen((found.find((file) => /SKILL\.md$/i.test(file.path)) ?? found[0])?.path ?? '');
      })
      .catch((e) => setError(errorMessage(e, 'Could not read the files.')));
  }, [name]);
  if (error) return <Problem>{error}</Problem>;
  if (!files) return <p className="b-dim">Reading the files…</p>;
  const file = files.find(({ path }) => path === open);
  return (
    <div className="b-maker-box b-reader">
      <ul className="b-tree">
        {files.map(({ path }) => (
          <li key={path}>
            <button
              type="button"
              title={path}
              aria-current={path === open || undefined}
              onClick={() => setOpen(path)}
            >
              <Icon name="file" />
              <span>{path}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="b-maker-read b-skill-text">
        {!file ? null : file.text === null ? (
          <p className="b-dim">This file can’t be shown as text.</p>
        ) : /\.(md|markdown|mdx)$/i.test(file.path) ? (
          <MarkdownContent content={file.text.replace(/^---\n[\s\S]*?\n---\n?/, '')} />
        ) : (
          <pre className="b-raw">{file.text}</pre>
        )}
      </div>
    </div>
  );
}

function Overview({
  plugin,
  onConnect,
}: {
  plugin: InstalledPlugin;
  onConnect: (item: Connectable) => void;
}) {
  const navigate = useNavigate();
  const { extensionsList } = useConfig();
  const entryOf = (name: string) =>
    extensionsList.find((entry) => nameToKey(entry.name) === nameToKey(name));
  return (
    <>
      {plugin.servers.length > 0 && (
        <section>
          <h2 className="b-h2">Connectors</h2>
          <ul className="b-plugrows b-boxed">
            {plugin.servers.map((server) => {
              const entry = entryOf(server.name);
              const item = fromServer(server);
              return (
                <li key={server.name}>
                  <span className="b-row-main">
                    <ToolLogo name={server.name} />
                    <span>
                      <b>{server.name}</b>
                      <small>{item.runs ?? item.by}</small>
                    </span>
                  </span>
                  <small className={entry?.enabled ? 'b-is-on' : undefined}>
                    {entry ? (entry.enabled ? 'Connected' : 'Turned off') : 'Not connected'}
                  </small>
                  {entry ? (
                    <Btn onClick={() => navigate(connectorPath(server.name))}>Open</Btn>
                  ) : (
                    known(server) && <Btn onClick={() => onConnect(item)}>Connect</Btn>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <Parts
        title="Skills"
        parts={plugin.skills}
        onUse={(name) => navigate('/pair', withSkill(name))}
      />
      <Parts
        title="Commands"
        parts={plugin.commands}
        onUse={(name) => navigate('/pair', withSkill(name))}
      />
      {plugin.agents.length > 0 && (
        <section>
          <h2 className="b-h2">Agents</h2>
          <ul className="b-parts">
            {plugin.agents.map((agent) => (
              <li key={agent}>
                <button
                  type="button"
                  onClick={() => navigate('/agents', { state: { open: agent } })}
                >
                  <b>{agent}</b>
                  <Icon name="right" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function PluginPage() {
  const { name = '' } = useParams();
  const navigate = useNavigate();
  const { plugins, error, load, remove } = usePlugins();
  const [tab, setTab] = useState<'overview' | 'files'>('overview');
  const [picked, setPicked] = useState<Connectable | null>(null);
  const [removing, setRemoving] = useState(false);
  const [updating, setUpdating] = useState(false);
  const plugin = plugins?.find((entry) => entry.name === name);

  if (!plugin) {
    return (
      <Detail title={skillTitle(name)} logo={<ToolLogo name={name} />}>
        {error ? (
          <Problem onRetry={() => void load()}>{error}</Problem>
        ) : (
          plugins && <p className="b-dim">This plugin is not here any more.</p>
        )}
      </Detail>
    );
  }

  const programs = plugin.servers.filter((server) => server.type === 'program');
  const hosts = [...new Set(plugin.servers.flatMap((server) => server.url ?? []).map(hostOf))];
  const online = /^(https?:|[\w.-]+\/[\w.-]+$)/i.test(plugin.source);
  const page = online
    ? /^https?:/i.test(plugin.source)
      ? plugin.source
      : `https://github.com/${plugin.source}`
    : '';

  return (
    <Detail
      title={skillTitle(plugin.name)}
      by={plugin.author ? `By ${plugin.author}` : lineOf(plugin)}
      logo={<ToolLogo name={plugin.name} />}
      words={plugin.description}
      actions={
        <>
          {plugin.own && (
            <Btn icon="edit" onClick={() => navigate('/plugins', { state: { edit: plugin.name } })}>
              Edit
            </Btn>
          )}
          <MoreMenu
            label={`More for ${plugin.name}`}
            items={[
              ...(online
                ? [
                    {
                      icon: 'refresh' as const,
                      label: 'Get the newest version',
                      onSelect: () => setUpdating(true),
                    },
                  ]
                : []),
              { icon: 'bin', label: 'Remove', onSelect: () => setRemoving(true) },
            ]}
          />
        </>
      }
      aside={
        <>
          <Fact title="Safety and access">
            {programs.length > 0 && (
              <p>
                <Icon name="monitor" />
                {`${listed(programs.map((server) => server.name))} ${
                  programs.length > 1 ? 'run programs' : 'runs a program'
                } on this computer, only after you connect ${programs.length > 1 ? 'them' : 'it'}`}
              </p>
            )}
            {hosts.length > 0 && (
              <p>
                <Icon name="globe" />
                Can send data to {listed(hosts)}, once connected
              </p>
            )}
            {plugin.hasHooks && (
              <p>
                <Icon name="stop" />
                It came with scripts that run by themselves. They were left out.
              </p>
            )}
            <p>
              <Icon name="shield" />
              Your guardrails and permissions apply to all of it
            </p>
          </Fact>
          {!plugin.own && plugin.source && (
            <Fact title="Source">
              {page ? (
                <button
                  type="button"
                  className="b-link"
                  onClick={() => void window.electron.openExternal(page)}
                >
                  {sourceInWords(plugin.source)}
                </button>
              ) : (
                sourceInWords(plugin.source)
              )}
            </Fact>
          )}
          {plugin.version && <Fact title="Version">{plugin.version}</Fact>}
          <Fact title="Added">
            {new Date(plugin.addedAt).toLocaleDateString('en-US', {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </Fact>
        </>
      }
    >
      <Tabs
        label="Parts of the plugin"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: 'Overview', icon: 'info' },
          { value: 'files', label: 'Files', icon: 'folder' },
        ]}
      />
      {tab === 'overview' ? (
        <Overview plugin={plugin} onConnect={setPicked} />
      ) : (
        <Files name={plugin.name} />
      )}
      {picked && <ConnectSheet key={picked.name} item={picked} onClose={() => setPicked(null)} />}
      {updating && (
        <PluginSheet
          start={{ source: plugin.source }}
          onConnect={(item) => {
            setUpdating(false);
            setPicked(item);
          }}
          onAdded={() => void load()}
          onClose={() => setUpdating(false)}
        />
      )}
      {removing && (
        <Confirm
          title={`Remove ${skillTitle(plugin.name)}?`}
          text={
            plugin.own
              ? 'You made this plugin, and its files are deleted. This can’t be undone.'
              : 'Its skills and agents go with it. Connectors it brought stay until you remove them.'
          }
          action="Remove plugin"
          onConfirm={() => {
            setRemoving(false);
            void remove(plugin).then((gone) => gone && navigate('/plugins'));
          }}
          onClose={() => setRemoving(false)}
        />
      )}
    </Detail>
  );
}
