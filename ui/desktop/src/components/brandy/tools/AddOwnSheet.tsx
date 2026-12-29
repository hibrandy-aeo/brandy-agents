import { useState } from 'react';
import { errorMessage } from '../../../utils/conversionUtils';
import { splitCmdAndArgs } from '../../settings/extensions/utils';
import { Btn, Choice, Field, Problem, Sheet } from '../ui';
import { ToolLogo } from '../ToolLogo';
import {
  apiConnection,
  fromServer,
  readPastedConfig,
  type Connectable,
  type ConnectField,
} from './connect';

type Kind = 'link' | 'api' | 'program' | 'paste';

const KINDS: { value: Kind; label: string }[] = [
  { value: 'link', label: 'MCP link' },
  { value: 'api', label: 'API with a key' },
  { value: 'program', label: 'Program' },
  { value: 'paste', label: 'Paste a config' },
];

const ABOUT: Record<Kind, string> = {
  link: 'For services that offer an address for AI apps. It often ends in /mcp.',
  api: 'For any service with a web API. Agents read its documentation and use your key.',
  program: 'For MCP servers that run on this computer, such as npx -y some-server.',
  paste: 'For setup guides that show a block with “mcpServers”.',
};

const AUTH = [
  { value: 'header Authorization: Bearer {key}', label: 'Bearer token (most common)' },
  { value: 'header X-API-Key: {key}', label: 'X-API-Key header' },
  {
    value: 'header Authorization: Basic {key64}',
    label: 'Username and password, as name:password',
  },
  { value: 'query api_key={key}', label: 'In the address, as api_key' },
  { value: 'query key={key}', label: 'In the address, as key' },
  { value: 'none', label: 'No key needed' },
];

const isWeb = (text: string) => /^https?:\/\/[^\s/]+/i.test(text.trim());

function ownApi(form: Record<string, string>): Connectable {
  const field: ConnectField = { id: 'key', label: 'Key', secret: true, required: true };
  return {
    name: form.name.trim(),
    words: form.words?.trim() || `The ${form.name.trim()} API.`,
    access: form.auth === 'none' ? 'open' : 'key',
    by: new URL(form.url).hostname,
    fields: form.auth === 'none' ? [] : [field],
    provesKey: false,
    prepare: ({ key = '' }) =>
      apiConnection(
        {
          name: form.name.trim(),
          words: form.words?.trim() || `The ${form.name.trim()} API.`,
          url: form.url.trim().replace(/\/+$/, ''),
          auth: form.auth,
          docs: form.docs?.trim(),
        },
        key.trim()
      ),
  };
}

export function AddOwnSheet({
  onPick,
  onClose,
}: {
  onPick: (item: Connectable) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>('link');
  const [form, setForm] = useState<Record<string, string>>({ auth: AUTH[0].value });
  const [found, setFound] = useState<Connectable[] | null>(null);
  const [problem, setProblem] = useState('');
  const set = (patch: Record<string, string>) => {
    setProblem('');
    setForm({ ...form, ...patch });
  };

  const complete =
    kind === 'paste'
      ? !!form.config?.trim()
      : !!form.name?.trim() && (kind === 'program' ? !!form.command?.trim() : !!form.url?.trim());

  const next = () => {
    try {
      if (kind === 'paste') {
        const items = readPastedConfig(form.config).map(fromServer);
        if (items.length === 1) onPick(items[0]);
        else setFound(items);
        return;
      }
      const name = form.name.trim();
      if (kind === 'program') {
        const { cmd, args } = splitCmdAndArgs(form.command);
        const env = Object.fromEntries(
          (form.keys ?? '')
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((key) => [key, ''])
        );
        onPick(fromServer({ name, type: 'program', command: cmd, args, env }));
        return;
      }
      if (!isWeb(form.url)) throw new Error('Enter the full address, starting with https://.');
      onPick(
        kind === 'api' ? ownApi(form) : fromServer({ name, type: 'http', url: form.url.trim() })
      );
    } catch (e) {
      setProblem(errorMessage(e, 'This does not look right. Check it again.'));
    }
  };

  if (found) {
    return (
      <Sheet label="Connections in this config" onClose={onClose}>
        <h2 className="b-h2">{found.length} connections in this config</h2>
        <p className="b-sheet-p">Connect them one at a time.</p>
        <ul className="b-catalog">
          {found.map((item) => (
            <li key={item.name}>
              <button type="button" onClick={() => onPick(item)}>
                <ToolLogo name={item.name} />
                <span>
                  <b>{item.name}</b>
                  <small>{item.runs ?? item.by}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  const name = (
    <Field label="Name">
      <input
        className="b-input"
        data-first
        maxLength={40}
        value={form.name ?? ''}
        placeholder="My shop"
        onChange={(e) => set({ name: e.target.value })}
      />
    </Field>
  );

  return (
    <Sheet label="Add your own connection" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        <h2 className="b-h2">Add your own connection</h2>
        <div className="b-kinds">
          <Choice
            label="Kind of connection"
            value={kind}
            options={KINDS}
            onChange={(value) => {
              setProblem('');
              setKind(value);
            }}
          />
          <p className="b-dim">{ABOUT[kind]}</p>
        </div>
        <div className="b-form">
          {kind === 'link' && (
            <>
              {name}
              <Field label="Address">
                <input
                  className="b-input"
                  value={form.url ?? ''}
                  placeholder="https://example.com/mcp"
                  onChange={(e) => set({ url: e.target.value })}
                />
              </Field>
            </>
          )}
          {kind === 'api' && (
            <>
              {name}
              <Field label="Base address" help="The part that is the same for every request.">
                <input
                  className="b-input"
                  value={form.url ?? ''}
                  placeholder="https://api.example.com/v1"
                  onChange={(e) => set({ url: e.target.value })}
                />
              </Field>
              <Field label="How the key is sent">
                <select
                  className="b-input"
                  value={form.auth}
                  onChange={(e) => set({ auth: e.target.value })}
                >
                  {AUTH.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Documentation (optional)"
                help="Agents read it to find the right request."
              >
                <input
                  className="b-input"
                  value={form.docs ?? ''}
                  placeholder="https://example.com/docs/api"
                  onChange={(e) => set({ docs: e.target.value })}
                />
              </Field>
              <Field label="What is it for? (optional)">
                <input
                  className="b-input"
                  value={form.words ?? ''}
                  placeholder="Bookings and customers of my studio."
                  onChange={(e) => set({ words: e.target.value })}
                />
              </Field>
            </>
          )}
          {kind === 'program' && (
            <>
              {name}
              <Field label="Command">
                <input
                  className="b-input"
                  spellCheck={false}
                  value={form.command ?? ''}
                  placeholder="npx -y @example/mcp-server"
                  onChange={(e) => set({ command: e.target.value })}
                />
              </Field>
              <Field
                label="Names of the keys it needs (optional)"
                help="You enter the keys themselves in the next step."
              >
                <input
                  className="b-input"
                  spellCheck={false}
                  value={form.keys ?? ''}
                  placeholder="EXAMPLE_API_KEY"
                  onChange={(e) => set({ keys: e.target.value })}
                />
              </Field>
            </>
          )}
          {kind === 'paste' && (
            <Field label="Config">
              <textarea
                className="b-input b-area b-code"
                data-first
                rows={9}
                spellCheck={false}
                value={form.config ?? ''}
                placeholder={
                  '{\n  "mcpServers": {\n    "example": { "command": "npx", "args": ["-y", "example-mcp"] }\n  }\n}'
                }
                onChange={(e) => set({ config: e.target.value })}
              />
            </Field>
          )}
        </div>
        {problem && <Problem>{problem}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn look="primary" type="submit" disabled={!complete}>
            Next
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
