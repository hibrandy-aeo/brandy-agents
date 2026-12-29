import type { InstalledPlugin, PluginServer } from '../../../brandy/api';
import type { ExtensionConfig } from '../../../types/extensions';
import { nameToKey } from '../../settings/extensions/utils';
import type { Tool } from '../tools/catalog';
import { TOOLS } from '../tools/catalog';
import { toolNamed } from '../tools/connect';

export const connectorPath = (name: string) => `/plugins/connector/${encodeURIComponent(name)}`;
export const pluginPath = (name: string) => `/plugins/plugin/${encodeURIComponent(name)}`;

const names = new Intl.ListFormat('en', { type: 'conjunction' });
export const listed = (words: string[]) => names.format(words);

export const hostOf = (url: string): string => {
  try {
    return new URL(url.replace('{site}', 'https://your-site')).hostname;
  } catch {
    return '';
  }
};

export function addressOf(config: ExtensionConfig): string {
  if (config.type === 'streamable_http') return config.uri;
  if (config.type !== 'stdio') return '';
  const args = config.args ?? [];
  if (config.cmd === 'brandy-tools') return args[args.indexOf('--base') + 1] ?? '';
  return [config.cmd, ...args].join(' ');
}

/** The tool of the list that a connection belongs to, also when it is a second account. */
export function toolOf(config: ExtensionConfig): Tool | undefined {
  const same = toolNamed(config.name);
  if (same) return same;
  const address = addressOf(config);
  return TOOLS.find((tool) => !tool.through && tool.url === address);
}

/** What a company calls itself on its own website. */
export const siteOfTool = (tool: Tool): string => {
  const host = hostOf(tool.url).split('.');
  const two = /^(co|com|org|net)$/.test(host.at(-2) ?? '') ? 3 : 2;
  return host.slice(-two).join('.');
};

const TRY: Record<string, [string, string]> = {
  Research: [
    'Use {name} to find what changed in my market this month.',
    'Use {name} to compare my three closest competitors.',
  ],
  'SEO and AI search': [
    'Use {name} to find the pages I should fix first.',
    'Use {name} to show which keywords I lost this month and why.',
  ],
  'Social media': [
    'Use {name} to show which of my posts worked best this month.',
    'Draft next week’s posts and put them into {name} as drafts.',
  ],
  'Email and SMS': [
    'Use {name} to tell me which emails people open and which they skip.',
    'Write a win-back email and save it in {name} as a draft.',
  ],
  'Ads and reports': [
    'Use {name} to find where I waste money on ads.',
    'Use {name} to write my weekly report in five lines.',
  ],
  Analytics: [
    'Use {name} to tell me what changed on my site this week.',
    'Use {name} to show where visitors leave before they sign up.',
  ],
  'Websites and stores': [
    'Use {name} to list the pages with weak titles and suggest new ones.',
    'Use {name} to find my best sellers and write a post about each.',
  ],
  'CRM and sales': [
    'Use {name} to list the deals that went quiet.',
    'Write a follow-up for each contact in {name} that I last spoke to in spring.',
  ],
  'Find leads': [
    'Use {name} to find twenty companies that fit my customers.',
    'Use {name} to find the right person at each of these companies.',
  ],
  'Forms and surveys': [
    'Use {name} to sum up what people said in my last survey.',
    'Build a short feedback form in {name} for new customers.',
  ],
  'Design and images': [
    'Use {name} to make three pictures for my next post.',
    'Make a banner in my brand colors with {name}.',
  ],
  'Video and audio': [
    'Use {name} to turn my last article into a short video.',
    'Use {name} to find the best moments of my last recording.',
  ],
  'Docs and notes': [
    'Find our launch plan in {name} and sum it up.',
    'Save this week’s content plan in {name}.',
  ],
  Planning: ['What is due this week in {name}?', 'Turn my launch plan into tasks in {name}.'],
  Meetings: [
    'Use {name} to sum up my last call and list what I promised.',
    'Find what customers asked for most in {name}.',
  ],
  'Support and reviews': [
    'Use {name} to find what customers complain about most.',
    'Draft replies to the newest reviews in {name}.',
  ],
  'PR and community': [
    'Use {name} to find journalists who write about my topic.',
    'Use {name} to show who mentioned my brand this month.',
  ],
  'Payments and finance': [
    'Use {name} to show which product sold best this month.',
    'Use {name} to find customers who are about to leave.',
  ],
  'Connect many apps': [
    'Which of my apps can you reach through {name}?',
    'Use {name} to save new leads into my spreadsheet.',
  ],
  'Data and code': [
    'What can you see in {name}?',
    'Use {name} to answer a question about my data.',
  ],
};

const ANY: [string, string] = [
  'What can you do with {name}?',
  'Use {name} to help me with this week’s work.',
];

export const promptsFor = (name: string, group?: string): string[] =>
  (TRY[group ?? ''] ?? ANY).map((words) => words.replace('{name}', name));

export const known = (server: PluginServer) => !!(server.url || server.command);

/** What a plugin brings that still has to be connected before agents can use it. */
export const waitingIn = (plugin: InstalledPlugin, extensions: ExtensionConfig[]) => {
  const taken = new Set(extensions.map((entry) => nameToKey(entry.name)));
  return plugin.servers.filter((server) => known(server) && !taken.has(nameToKey(server.name)));
};

const kinds = (plugin: InstalledPlugin) =>
  [
    plugin.servers.length > 0 && (plugin.servers.length > 1 ? 'connectors' : 'connector'),
    plugin.skills.length > 0 && (plugin.skills.length > 1 ? 'skills' : 'skill'),
    plugin.commands.length > 0 && (plugin.commands.length > 1 ? 'commands' : 'command'),
    plugin.agents.length > 0 && (plugin.agents.length > 1 ? 'agents' : 'agent'),
  ].filter((kind): kind is string => !!kind);

export const sourceInWords = (source: string): string => {
  if (/^([a-z]:)?[\\/]/i.test(source)) return source.split(/[\\/]/).at(-1) ?? source;
  return source.replace(/^(https?:\/\/)?(www\.)?github\.com\//, '');
};

/** "Connector and skills from stripe/ai", as the line below a plugin's name. */
export function lineOf(plugin: InstalledPlugin): string {
  const what = listed(kinds(plugin)).replace(/^./, (first) => first.toUpperCase());
  if (plugin.own) return `${what}, made by you`;
  return plugin.source ? `${what} from ${sourceInWords(plugin.source)}` : what;
}
