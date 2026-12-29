/** Lists of plugins that other people keep on GitHub. Only the list is read here. */
import type { Market, MarketPlugin } from './api';
import { parseGitHub } from './plugins';
import { readStore, writeStore } from './store';

const LIST = '.claude-plugin/marketplace.json';
const MAX_PLUGINS = 1000;

type Json = Record<string, unknown>;
const asText = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const asObject = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};

function placeOf(entry: Json, repo: string): Pick<MarketPlugin, 'source' | 'only'> | null {
  if (typeof entry.source === 'string') return { source: repo, only: asText(entry.name) };
  const { source, repo: other, url, path, ref } = asObject(entry.source);
  if (source === 'npm') return null;
  const place = parseGitHub(asText(other) || asText(url));
  if (!place) return null;
  const folder = asText(path).replace(/^\.?\/+|\/+$/g, '');
  const branch = asText(ref) || place.ref;
  if (!folder && branch === 'HEAD') return { source: place.repo };
  return {
    source: `https://github.com/${place.repo}/tree/${branch}${folder ? `/${folder}` : ''}`,
  };
}

export function readMarket(text: string, repo: string): Market {
  const list = asObject(JSON.parse(text));
  const owner = asText(asObject(list.owner).name) || repo.split('/')[0];
  const plugins = (Array.isArray(list.plugins) ? list.plugins : [])
    .slice(0, MAX_PLUGINS)
    .map(asObject)
    .flatMap((entry): MarketPlugin[] => {
      const name = asText(entry.name);
      const place = placeOf(entry, repo);
      if (!name || !place) return [];
      return [
        {
          ...place,
          name,
          description: asText(entry.description),
          author: asText(entry.author) || asText(asObject(entry.author).name) || owner,
          category: asText(entry.category),
        },
      ];
    });
  return { source: repo, name: asText(list.name) || repo.split('/')[1], owner, plugins };
}

export class Markets {
  constructor(
    private readonly configDir: string,
    private readonly fetchUrl: (url: string) => Promise<Response>
  ) {}

  list(): Market[] {
    return (readStore(this.configDir, 'markets') as Market[] | null) ?? [];
  }

  /** Reads the list again when it is there already. */
  async add(source: string): Promise<Market> {
    const place = parseGitHub(source);
    if (!place) throw new Error('Paste a GitHub address such as github.com/name/marketplace.');
    const response = await this.fetchUrl(
      `https://raw.githubusercontent.com/${place.repo}/${encodeURIComponent(place.ref)}/${LIST}`
    );
    if (response.status === 404) {
      throw new Error(
        'There is no list of plugins at this address. If it is one plugin, use Upload plugin.'
      );
    }
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`);
    const market = readMarket(await response.text(), place.repo);
    if (market.plugins.length === 0) throw new Error('This list has no plugins that work here.');
    const others = this.list().filter((other) => other.source !== market.source);
    writeStore(this.configDir, 'markets', [...others, market]);
    return market;
  }

  remove(source: string): void {
    writeStore(
      this.configDir,
      'markets',
      this.list().filter((market) => market.source !== source)
    );
  }
}
