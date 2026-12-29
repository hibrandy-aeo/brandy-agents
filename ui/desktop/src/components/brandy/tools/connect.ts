import { acpDeleteSession, acpNewSession, hiddenSessions } from '../../../acp/sessions';
import { listTools } from '../../../acp/permissions';
import { addSessionExtension } from '../../../acp/session-extensions';
import type { PluginServer, RegistryEntry } from '../../../brandy/api';
import type { ExtensionConfig } from '../../../types/extensions';
import { getEffectiveWorkingDir } from '../../../utils/workingDir';
import { nameToKey } from '../../settings/extensions/utils';
import { toolLogo } from '../ToolLogo';
import { TOOLS, type Tool } from './catalog';

/** Long enough to find a password and sign in. The engine gives up at the same moment. */
const SIGN_IN_SECONDS = 300;

export interface ConnectField {
  id: string;
  label: string;
  help?: string;
  link?: string;
  placeholder?: string;
  secret: boolean;
  required: boolean;
}

export interface Prepared {
  config: ExtensionConfig;
  /** Values for the app's secret storage, by the name that the config refers to. */
  secrets: Record<string, string>;
}

/** Anything the user can connect, wherever it was found. */
export interface Connectable {
  name: string;
  words: string;
  logo?: string;
  access: Tool['access'];
  /** Who receives what agents send. */
  by: string;
  /** Shown before connecting, when there is something the user would not expect. */
  note?: string;
  /** Whether it wants a sign-in shows only when connecting, as nobody has tried it yet. */
  maySignIn?: boolean;
  /** The address where this app has to register itself before the user can sign in. */
  registersAt?: string;
  /** Runs a program on this computer instead of talking to a website. */
  runs?: string;
  fields: ConnectField[];
  /** Whether connecting proves that the key works. */
  provesKey: boolean;
  prepare: (values: Record<string, string>) => Prepared;
}

const secretName = (name: string, field = 'KEY') =>
  `BRANDY_${name}_${field}`.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^(www|mcp|api)\./, '');
  } catch {
    return '';
  }
};

const siteOf = (text: string) =>
  (/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`).replace(/\/+$/, '');

const web = (
  name: string,
  description: string,
  uri: string,
  headers: Record<string, string> = {},
  env_keys: string[] = []
): ExtensionConfig => ({
  type: 'streamable_http',
  name,
  description,
  uri,
  headers,
  env_keys,
  envs: {},
  timeout: SIGN_IN_SECONDS,
});

const program = (
  name: string,
  description: string,
  cmd: string,
  args: string[],
  env_keys: string[] = []
): ExtensionConfig => ({
  type: 'stdio',
  name,
  description,
  cmd,
  args,
  env_keys,
  envs: {},
  timeout: SIGN_IN_SECONDS,
});

export interface ApiDetails {
  name: string;
  words: string;
  url: string;
  auth: string;
  docs?: string;
}

export function apiConnection(api: ApiDetails, key: string): Prepared {
  const variable = secretName(api.name);
  const args = ['api', '--name', api.name, '--base', api.url, '--auth', api.auth];
  if (api.docs) args.push('--docs', api.docs);
  args.push('--key-env', variable);
  return {
    config: program(api.name, api.words, 'brandy-tools', args, key ? [variable] : []),
    secrets: key ? { [variable]: key } : {},
  };
}

export function fromTool(tool: Tool): Connectable {
  if (tool.through) {
    return {
      ...fromTool(toolNamed(tool.through)!),
      note: `${tool.name} lets only apps in that it has approved, and this one is not on its list yet. Connect ${tool.through} and add ${tool.name} there.`,
    };
  }
  const fields: ConnectField[] = [];
  if (tool.site) {
    fields.push({ id: 'site', ...tool.site, secret: false, required: true });
  }
  if (tool.key) {
    const { label, find, link, placeholder } = tool.key;
    fields.push({ id: 'key', label, help: find, link, placeholder, secret: true, required: true });
  }
  return {
    name: tool.name,
    words: tool.words,
    logo: toolLogo(tool),
    access: tool.access,
    by: tool.site ? 'the address you enter' : hostOf(tool.url),
    registersAt: tool.registers && tool.url,
    fields,
    provesKey: tool.kind === 'mcp',
    prepare: ({ site = '', key = '' }) => {
      const url = tool.url.replace('{site}', site && siteOf(site));
      if (tool.kind === 'mcp') return { config: web(tool.name, tool.words, url), secrets: {} };
      const filled = tool.key?.shape ? tool.key.shape.replace('{key}', key.trim()) : key.trim();
      return apiConnection({ ...tool, url, auth: tool.auth! }, filled);
    },
  };
}

const PLACEHOLDER = new RegExp(
  [
    '^$',
    '^<.*>$',
    '^\\[.*\\]$',
    '\\$\\{?\\w+\\}?',
    '^(your|my|change|replace|insert|paste|put|enter|example)(?![a-z])',
    '(xxx|\\*\\*\\*|\\.\\.\\.)',
    '^(\\w+_)?(key|token|secret|password)$',
    '_here$',
  ].join('|'),
  'i'
);

export function fromEntry(entry: RegistryEntry): Connectable {
  const http = entry.type === 'http';
  const known = Object.fromEntries(
    entry.inputs
      .filter((input) => input.value && !/\{\w+\}/.test(input.value))
      .map((input) => [input.name, input.value])
  );
  return {
    name: entry.title,
    words: entry.description,
    access: http && entry.inputs.length === 0 ? 'account' : entry.inputs.length ? 'key' : 'open',
    maySignIn: http && entry.inputs.length === 0,
    by: http ? hostOf(entry.url!) : entry.publisher,
    runs: http ? undefined : [entry.command, ...(entry.args ?? [])].join(' '),
    fields: entry.inputs
      .filter((input) => !(input.name in known))
      .map((input) => ({
        id: input.name,
        label: /^authorization$/i.test(input.name) ? 'Key or access token' : input.name,
        help: input.description,
        secret: input.secret,
        required: input.required,
      })),
    provesKey: http,
    prepare: (values) => {
      const all = { ...known, ...values };
      const filled = entry.inputs.filter((input) => all[input.name]?.trim());
      if (!http) {
        return {
          config: program(
            entry.title,
            entry.description,
            entry.command!,
            entry.args ?? [],
            filled.map((input) => input.name)
          ),
          secrets: Object.fromEntries(filled.map(({ name }) => [name, all[name].trim()])),
        };
      }
      const variable = (header: string) => secretName(entry.title, header);
      return {
        config: web(
          entry.title,
          entry.description,
          entry.url!,
          Object.fromEntries(
            filled.map(({ name, value }) => [
              name,
              /\{\w+\}/.test(value)
                ? value.replace(/\{\w+\}/, `\${${variable(name)}}`)
                : `\${${variable(name)}}`,
            ])
          ),
          filled.map(({ name }) => variable(name))
        ),
        secrets: Object.fromEntries(
          filled.map(({ name, value }) => [
            variable(name),
            BEARER.test(value) ? all[name].trim().replace(BEARER, '') : all[name].trim(),
          ])
        ),
      };
    },
  };
}

const BEARER = /^Bearer\s+/i;

/** Keeps the way a key is sent, but not the example that stands in for the key. */
function withoutExample(value: string): string {
  if (!PLACEHOLDER.test(value.replace(BEARER, ''))) return value;
  return BEARER.test(value) ? 'Bearer {key}' : '';
}

/** A connection from a plugin or a pasted config. Example values are asked for again. */
export function fromServer(server: PluginServer): Connectable {
  const values = server.type === 'http' ? server.headers : server.env;
  return fromEntry({
    id: server.name,
    title: server.name,
    description: '',
    website: '',
    publisher: 'a program on this computer',
    type: server.type,
    url: server.url,
    command: server.command,
    args: server.args,
    inputs: Object.entries(values ?? {}).map(([name, value]) => ({
      name,
      description: '',
      secret: true,
      required: true,
      value: withoutExample(value),
    })),
  });
}

/** A connection from an install link on a website that still needs its keys. */
export const fromLink = (config: ExtensionConfig): Connectable =>
  fromServer(
    config.type === 'streamable_http'
      ? {
          name: config.name,
          type: 'http',
          url: config.uri,
          headers: Object.fromEntries(Object.keys(config.headers ?? {}).map((name) => [name, ''])),
        }
      : {
          name: config.name,
          type: 'program',
          command: config.type === 'stdio' ? config.cmd : '',
          args: config.type === 'stdio' ? config.args : [],
          env: Object.fromEntries(
            [
              ...('env_keys' in config ? (config.env_keys ?? []) : []),
              ...('envs' in config ? Object.keys(config.envs ?? {}) : []),
            ].map((name) => [name, ''])
          ),
        }
  );

/** Reads the config that most tools print in their setup guide. */
export function readPastedConfig(text: string): PluginServer[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'This is not complete JSON. Copy the whole block, from the first { to the last }.'
    );
  }
  const root = parsed as Record<string, unknown>;
  const listed = (root.mcpServers ?? root.servers ?? root) as Record<string, unknown>;
  const single = 'command' in listed || 'url' in listed ? { 'New connection': listed } : listed;
  const strings = (value: unknown) =>
    Object.fromEntries(Object.entries((value ?? {}) as object).map(([k, v]) => [k, String(v)]));
  const servers = Object.entries(single).flatMap(([name, value]): PluginServer[] => {
    const server = (value ?? {}) as Record<string, unknown>;
    const url = server.url ?? server.httpUrl ?? server.serverUrl;
    if (typeof url === 'string') {
      return [{ name, type: 'http', url, headers: strings(server.headers) }];
    }
    if (typeof server.command !== 'string') return [];
    const args = Array.isArray(server.args) ? server.args.map(String) : [];
    return [{ name, type: 'program', command: server.command, args, env: strings(server.env) }];
  });
  if (servers.length === 0) {
    throw new Error(
      'No connection was found in this text. It should contain a "command" or a "url".'
    );
  }
  return servers;
}

/** The same connection, but signed in with a key instead of the browser. */
export const withKey = (item: Connectable): Connectable => ({
  ...item,
  access: 'key',
  maySignIn: false,
  registersAt: undefined,
  fields: [
    ...item.fields,
    {
      id: 'token',
      label: 'Key or access token',
      help: `Look in the settings of ${item.name}, often under API or Developers.`,
      secret: true,
      required: true,
    },
  ],
  prepare: (values) => {
    const { config, secrets } = item.prepare(values);
    if (config.type !== 'streamable_http') return { config, secrets };
    const variable = secretName(item.name);
    return {
      config: {
        ...config,
        headers: { ...config.headers, Authorization: `Bearer \${${variable}}` },
        env_keys: [...(config.env_keys ?? []), variable],
      },
      secrets: { ...secrets, [variable]: values.token.trim() },
    };
  },
});

export interface RemoteTool {
  name: string;
  words: string;
}

/** Needs no key and is never asked anything: tools connect before a model is set up. */
const ANY_PROVIDER = 'ollama';

/** Some services sign users in only for apps that have registered with them first. */
async function registered(url: string, { config, secrets }: Prepared): Promise<Prepared> {
  const client = await window.electron.brandy.registerApp(url);
  if (!client.secret)
    return { config: { ...config, client_id: client.id } as ExtensionConfig, secrets };
  const variable = secretName(config.name, 'CLIENT_SECRET');
  return {
    config: { ...config, client_id: client.id, client_secret_key: variable } as ExtensionConfig,
    secrets: { ...secrets, [variable]: client.secret },
  };
}

export const prepared = async (
  item: Connectable,
  values: Record<string, string>
): Promise<Prepared> =>
  item.registersAt ? registered(item.registersAt, item.prepare(values)) : item.prepare(values);

/** Opens the connection in a chat nobody sees, which is also what starts a sign-in. */
export async function askForTools(config: ExtensionConfig): Promise<RemoteTool[]> {
  const { sessionId } = await acpNewSession(await getEffectiveWorkingDir(), [], {
    provider: ANY_PROVIDER,
  });
  hiddenSessions.add(sessionId);
  try {
    await addSessionExtension(sessionId, { ...config, available_tools: [] });
    const prefix = `${nameToKey(config.name)}__`;
    return (await listTools(sessionId, nameToKey(config.name))).map((tool) => ({
      name: tool.name.startsWith(prefix) ? tool.name.slice(prefix.length) : tool.name,
      words: tool.description ?? '',
    }));
  } finally {
    void acpDeleteSession(sessionId).catch((error) =>
      console.warn('[Brandy] Could not remove the throwaway chat:', error)
    );
  }
}

const OWN = new Set(['marketing', 'search', 'memory', 'desktopcontrol', 'chrome']);

/** What the user connected, as opposed to what the app brings along. */
export const isConnection = (extension: ExtensionConfig): boolean =>
  (extension.type === 'streamable_http' || extension.type === 'stdio') &&
  !OWN.has(nameToKey(extension.name));

export const toolNamed = (name: string): Tool | undefined =>
  TOOLS.find((tool) => nameToKey(tool.name) === nameToKey(name));

/** Says in plain words why it failed. The engine's own text stays available to copy. */
export function whyNot(item: Connectable, error: string): string {
  if (/401|403|unauthori[sz]ed|forbidden|invalid.{0,12}(key|token)/i.test(error)) {
    return item.fields.some((field) => field.secret)
      ? `${item.name} did not accept the key. Copy it again and check that it is still active.`
      : `${item.name} did not let this app sign in.`;
  }
  if (/auth(orization)? required/i.test(error)) {
    return `The sign-in at ${item.name} did not finish. Try again, and allow access on the page that opens.`;
  }
  if (/ENOENT|not found|No such file|cannot find/i.test(error) && item.runs) {
    const [command] = item.runs.split(' ');
    return `The program “${command}” is not on this computer. Install it first, then try again.`;
  }
  if (/timed? ?out|elapsed/i.test(error)) {
    return `${item.name} did not answer in time. Try again and finish the sign-in within five minutes.`;
  }
  if (/dns|lookup address|connect error|network|unreachable|refused/i.test(error)) {
    return `${item.name} can’t be reached. Check your internet connection and the address.`;
  }
  if (/registration|oauth|client_id|metadata/i.test(error)) {
    return `${item.name} only lets apps in that it has approved, and this one is not on its list yet.`;
  }
  return `${item.name} did not connect.`;
}
