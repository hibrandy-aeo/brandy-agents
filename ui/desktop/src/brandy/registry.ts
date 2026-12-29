import type { RegistryEntry, RegistryInput } from './api';

const REGISTRY = 'https://registry.modelcontextprotocol.io/v0/servers';
const RESULTS = 40;

type Json = Record<string, unknown>;

const list = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

const inputs = (value: unknown): RegistryInput[] =>
  list(value)
    .filter((input) => text(input.name))
    .map((input) => ({
      name: text(input.name),
      description: text(input.description),
      secret: input.isSecret === true,
      required: input.isRequired === true,
      value: text(input.value) || text(input.default),
    }));

/** Fixed arguments only. One that the user has to fill in needs the author's own guide. */
const fixedArgs = (value: unknown): string[] | null => {
  const args: string[] = [];
  for (const arg of list(value)) {
    const content = text(arg.value) || text(arg.default);
    if (!content || /\{\w+\}/.test(content)) {
      if (arg.isRequired === true) return null;
      continue;
    }
    if (arg.type === 'named') args.push(text(arg.name));
    args.push(content);
  }
  return args;
};

/** The first part of the id is a domain or GitHub name that the registry has checked. */
const publisherOf = (id: string) => {
  const parts = id.split('/')[0].split('.');
  if (parts[0] === 'io' && parts[1] === 'github') return `${parts.slice(2).join('.')} on GitHub`;
  return parts
    .reverse()
    .join('.')
    .replace(/^www\./, '');
};

export function readEntry(raw: Json): RegistryEntry | null {
  const id = text(raw.name);
  const base = {
    id,
    title: text(raw.title) || id.split('/').pop() || id,
    description: text(raw.description),
    website: text(raw.websiteUrl) || text((raw.repository as Json | undefined)?.url),
    publisher: publisherOf(id),
  };
  const remote = list(raw.remotes).find(
    (item) => item.type === 'streamable-http' && /^https:\/\/[^{}]+$/.test(text(item.url))
  );
  if (remote)
    return { ...base, type: 'http', url: text(remote.url), inputs: inputs(remote.headers) };

  for (const item of list(raw.packages)) {
    const name = text(item.identifier);
    const version = text(item.version);
    if ((item.transport as Json | undefined)?.type !== 'stdio' || !name) continue;
    const before = fixedArgs(item.runtimeArguments);
    const after = fixedArgs(item.packageArguments);
    if (!before || !after) continue;
    const run =
      item.registryType === 'npm'
        ? { command: 'npx', args: ['-y', ...before, `${name}@${version || 'latest'}`, ...after] }
        : item.registryType === 'pypi'
          ? { command: 'uvx', args: [...before, version ? `${name}==${version}` : name, ...after] }
          : null;
    if (run) {
      return { ...base, type: 'program', ...run, inputs: inputs(item.environmentVariables) };
    }
  }
  return null;
}

/** The public list of MCP servers. Anyone can add to it, so the app says who published each. */
export async function searchRegistry(
  query: string,
  fetchUrl: (url: string) => Promise<Response>
): Promise<RegistryEntry[]> {
  const params = new URLSearchParams({
    search: query.trim(),
    limit: String(RESULTS),
    version: 'latest',
  });
  const response = await fetchUrl(`${REGISTRY}?${params}`);
  if (!response.ok) throw new Error('The public list did not answer. Try again in a minute.');
  const { servers } = (await response.json()) as { servers?: { server?: Json }[] };
  const seen = new Set<string>();
  return (servers ?? []).flatMap(({ server }) => {
    const entry = server && readEntry(server);
    if (!entry || seen.has(entry.id)) return [];
    seen.add(entry.id);
    return [entry];
  });
}
