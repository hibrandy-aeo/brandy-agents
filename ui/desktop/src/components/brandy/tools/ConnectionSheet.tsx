import { useCallback, useEffect, useState } from 'react';
import { toastError, toastSuccess } from '../../../toasts';
import type { ExtensionConfig } from '../../../types/extensions';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig, type FixedExtensionEntry } from '../../ConfigContext';
import { connectionLogo, ToolLogo } from '../ToolLogo';
import { Btn, Confirm, Field, Problem, Sheet } from '../ui';
import { askForTools, type RemoteTool } from './connect';

const addressOf = (config: ExtensionConfig) => {
  if (config.type === 'streamable_http') return config.uri;
  if (config.type !== 'stdio') return '';
  const base = config.args?.[(config.args?.indexOf('--base') ?? -1) + 1];
  return config.cmd === 'brandy-tools' ? base : [config.cmd, ...(config.args ?? [])].join(' ');
};

/** One connection: what agents may use of it, its key, and the way out. */
export function ConnectionSheet({
  entry,
  onClose,
}: {
  entry: FixedExtensionEntry;
  onClose: () => void;
}) {
  const { addExtension, removeExtension, upsert, remove, extensionsList } = useConfig();
  const { enabled, configKey: _configKey, ...config } = entry;
  const keys = 'env_keys' in config ? (config.env_keys ?? []) : [];
  const [tools, setTools] = useState<RemoteTool[] | null>(null);
  const [error, setError] = useState('');
  const [allowed, setAllowed] = useState<Set<string> | null>(null);
  const [newKeys, setNewKeys] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(() => {
    setError('');
    askForTools(config as ExtensionConfig)
      .then((list) => {
        setTools(list);
        const limited = config.available_tools ?? [];
        setAllowed(new Set(limited.length ? limited : list.map((tool) => tool.name)));
      })
      .catch((e) => setError(errorMessage(e, `${entry.name} did not answer.`)));
    // The sheet is opened for one entry and closed after a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.configKey]);
  useEffect(load, [load]);

  const save = async () => {
    setSaving(true);
    try {
      for (const [name, value] of Object.entries(newKeys)) {
        if (value.trim()) await upsert(name, value.trim(), true);
      }
      if (tools && allowed) {
        const list = tools.map((tool) => tool.name).filter((name) => allowed.has(name));
        await addExtension(
          entry.name,
          {
            ...(config as ExtensionConfig),
            available_tools: list.length === tools.length ? [] : list,
          },
          enabled && list.length > 0
        );
      }
      toastSuccess({ title: `${entry.name} is updated`, msg: 'New chats use the change.' });
      onClose();
    } catch (e) {
      toastError({ title: `Could not change ${entry.name}`, msg: errorMessage(e, 'Try again.') });
      setSaving(false);
    }
  };

  const disconnect = async () => {
    try {
      await removeExtension(entry.name);
      const shared = extensionsList
        .filter((other) => other.name !== entry.name)
        .flatMap((other) => ('env_keys' in other && other.env_keys) || []);
      for (const name of keys) {
        if (!shared.includes(name)) await remove(name, true);
      }
      // Only now, because a lost sign-in of a tool that is still there would be put back.
      if (entry.type === 'streamable_http') await remove(`oauth_creds_${entry.name}`, true);
      onClose();
    } catch (e) {
      toastError({ title: `Could not remove ${entry.name}`, msg: errorMessage(e, 'Try again.') });
    }
  };

  if (removing) {
    return (
      <Confirm
        title={`Remove ${entry.name}?`}
        text={`Agents can no longer use it, and its key is deleted from this computer. Your ${entry.name} account does not change.`}
        action="Remove connection"
        onConfirm={() => void disconnect()}
        onClose={() => setRemoving(false)}
      />
    );
  }

  return (
    <Sheet label={entry.name} onClose={onClose} size="wide">
      <div className="b-connect-h">
        <ToolLogo name={entry.name} picture={connectionLogo(entry)} />
        <div>
          <h2 className="b-h2">{entry.name}</h2>
          <p className="b-dim b-break">{addressOf(config as ExtensionConfig)}</p>
        </div>
      </div>
      <div className="b-sheet-scroll">
        {keys.length > 0 && (
          <div className="b-form">
            {keys.map((name) => (
              <Field
                key={name}
                label={keys.length === 1 ? 'New key' : `New value for ${name}`}
                help="Leave it empty to keep the one you have."
              >
                <input
                  className="b-input"
                  type="password"
                  autoComplete="off"
                  value={newKeys[name] ?? ''}
                  onChange={(e) => setNewKeys({ ...newKeys, [name]: e.target.value })}
                />
              </Field>
            ))}
          </div>
        )}
        <h3 className="b-h3">What agents may use</h3>
        {error ? (
          <Problem
            onRetry={() => {
              setTools(null);
              load();
            }}
          >
            {entry.name} did not answer, so its list can’t be shown. If you just signed out or
            changed the key, connect it again.
          </Problem>
        ) : !tools || !allowed ? (
          <p className="b-dim" role="status">
            Asking {entry.name} what it can do…
          </p>
        ) : (
          <ul className="b-checks">
            {tools.map((tool) => (
              <li key={tool.name}>
                <label>
                  <input
                    type="checkbox"
                    checked={allowed.has(tool.name)}
                    onChange={(e) => {
                      const next = new Set(allowed);
                      if (e.target.checked) next.add(tool.name);
                      else next.delete(tool.name);
                      setAllowed(next);
                    }}
                  />
                  <span>
                    <b>{tool.name.replace(/[_-]+/g, ' ')}</b>
                    <small>{tool.words.split('\n')[0]}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="b-act b-end">
        <Btn className="b-quiet" onClick={() => setRemoving(true)}>
          Remove connection
        </Btn>
        <span className="b-grow" />
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn look="primary" disabled={saving} onClick={() => void save()}>
          Save changes
        </Btn>
      </div>
    </Sheet>
  );
}
