import { useEffect, useState } from 'react';
import type { PluginPreview, PluginServer } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { needAccount } from '../account/account';
import { Btn, Field, Problem, Sheet } from '../ui';
import { ToolLogo } from '../ToolLogo';
import { fromServer, type Connectable } from './connect';

const EXAMPLES = ['anthropics/skills', 'coreyhaines31/marketingskills'];

export const count = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');

export interface PluginSource {
  source: string;
  /** One plugin of an address that holds many. */
  only?: string;
}

const contents = (plugin: PluginPreview) =>
  [
    count(plugin.skills.length, 'skill'),
    count(plugin.commands.length, 'command'),
    count(plugin.agents.length, 'agent'),
    count(plugin.servers.length, 'connection'),
  ]
    .filter(Boolean)
    .join(', ');

/** Looks inside a plugin before anything is added, so the user can see what it brings. */
export function PluginSheet({
  start,
  onConnect,
  onAdded,
  onClose,
}: {
  /** Skips the question for an address. */
  start?: PluginSource;
  onConnect: (item: Connectable) => void;
  onAdded: () => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState(start?.source ?? '');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [found, setFound] = useState<{ stage: string; plugins: PluginPreview[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [servers, setServers] = useState<PluginServer[] | null>(null);

  const look = async (from: string, only?: string) => {
    setBusy('Looking inside…');
    setProblem('');
    try {
      const result = await window.electron.brandy.plugins.inspect(from, only);
      setFound(result);
      setPicked(new Set(result.plugins.length === 1 ? [result.plugins[0].id] : []));
    } catch (e) {
      setProblem(errorMessage(e, 'This plugin could not be read. Check the address.'));
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    if (start) void look(start.source, start.only);
    // The sheet is opened for one plugin and closed after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const install = async () => {
    if (!(await needAccount('Agents follow what is written in a plugin.'))) return;
    setBusy('Adding…');
    setProblem('');
    try {
      const added = await window.electron.brandy.plugins.install(found!.stage, [...picked]);
      onAdded();
      if (added.length === 0) onClose();
      else setServers(added);
    } catch (e) {
      setProblem(errorMessage(e, 'This plugin could not be added.'));
    } finally {
      setBusy('');
    }
  };

  if (servers) {
    return (
      <Sheet label="Plugin added" onClose={onClose}>
        <h2 className="b-h2">Added. It also brings connections</h2>
        <p className="b-sheet-p">
          They stay off until you connect them, here or later under Plugins.
        </p>
        <ul className="b-catalog">
          {servers.map((server) => {
            const item = fromServer(server);
            return (
              <li key={server.name}>
                <button type="button" onClick={() => onConnect(item)}>
                  <ToolLogo name={server.name} />
                  <span>
                    <b>{server.name}</b>
                    <small>{item.runs ?? item.by}</small>
                  </span>
                  <em>Connect</em>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="b-act b-end">
          <Btn onClick={onClose}>Later</Btn>
        </div>
      </Sheet>
    );
  }

  if (found) {
    const many = found.plugins.length > 1;
    return (
      <Sheet label="What is in this plugin" onClose={onClose} size="wide">
        <h2 className="b-h2">
          {many ? `${found.plugins.length} plugins at this address` : found.plugins[0].name}
        </h2>
        <p className="b-sheet-p">
          Skills and agents are instructions your agents will follow, so only add plugins from
          people you trust.
        </p>
        <div className="b-sheet-scroll">
          <ul className="b-checks">
            {found.plugins.map((plugin) => (
              <li key={plugin.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.has(plugin.id)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(plugin.id);
                      else next.delete(plugin.id);
                      setPicked(next);
                    }}
                  />
                  <span>
                    <b>{plugin.name}</b>
                    <small>
                      {[contents(plugin), plugin.description].filter(Boolean).join('. ')}
                    </small>
                  </span>
                </label>
                {!many && (
                  <ul className="b-inside">
                    {[...plugin.agents, ...plugin.skills, ...plugin.commands].map((part, index) => (
                      <li key={`${part.name}-${index}`}>
                        <b>{part.name}</b> {part.description}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          {found.plugins.some((plugin) => plugin.hasHooks) && (
            <p className="b-note">
              Scripts that would run by themselves in the background are left out.
            </p>
          )}
          {found.plugins.some((plugin) => plugin.servers.length > 0) && (
            <p className="b-note">Its connectors stay off until you connect each one yourself.</p>
          )}
        </div>
        {problem && <Problem>{problem}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={() => (start ? onClose() : setFound(null))}>
            {start ? 'Cancel' : 'Back'}
          </Btn>
          <Btn look="primary" disabled={picked.size === 0 || !!busy} onClick={() => void install()}>
            {busy || (picked.size > 1 ? `Add ${picked.size} plugins` : 'Add plugin')}
          </Btn>
        </div>
      </Sheet>
    );
  }

  if (start) {
    return (
      <Sheet label="Look inside the plugin" onClose={onClose}>
        <h2 className="b-h2">{start.only ?? 'Looking inside'}</h2>
        {problem ? (
          <Problem onRetry={() => void look(start.source, start.only)}>{problem}</Problem>
        ) : (
          <p role="status" className="b-waiting b-dim">
            <i className="b-run-dots" aria-hidden />
            Looking inside
          </p>
        )}
        <div className="b-act b-end">
          <Btn data-first onClick={onClose}>
            Cancel
          </Btn>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet label="Add a plugin" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void look(source.trim());
        }}
      >
        <h2 className="b-h2">Add a plugin</h2>
        <p className="b-sheet-p">
          A plugin is a bundle of skills, agents and connections. Plugins made for Claude, Codex and
          Goose work here.
        </p>
        <Field label="GitHub address">
          <input
            className="b-input"
            data-first
            spellCheck={false}
            value={source}
            placeholder="github.com/name/plugin"
            onChange={(e) => setSource(e.target.value)}
          />
        </Field>
        <div className="b-links">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" onClick={() => setSource(example)}>
              {example}
            </button>
          ))}
        </div>
        {problem && <Problem>{problem}</Problem>}
        <div className="b-act b-end">
          <Btn
            icon="folder"
            disabled={!!busy}
            onClick={async () => {
              const folder = await window.electron.brandy.chooseFolder('Choose the plugin folder');
              if (folder) void look(folder);
            }}
          >
            From a folder
          </Btn>
          <span className="b-grow" />
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn look="primary" type="submit" disabled={!source.trim() || !!busy}>
            {busy || 'Look inside'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
