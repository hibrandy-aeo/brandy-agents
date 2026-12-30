import type { IconName } from '../marks';
import { languageOfFile } from '../../../utils/codeFiles';
import { skillInWords } from '../skills/title';
import { sourceName } from '../tools/sourceName';

export interface ToolLine {
  icon: IconName;
  /** What the agent wants to do, as it reads after "wants to". */
  ask: string;
  /** The same once it happened. */
  did: string;
  /** The connected tool it went through, when it is not one of our own. */
  via?: string;
}

type Args = Record<string, unknown>;

const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const MAX_PART = 70;
const short = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > MAX_PART ? `${line.slice(0, MAX_PART)}…` : line;
};

const given = (args: Args, keys: string[]) =>
  keys.map((key) => args[key]).find((value) => typeof value === 'string' && value.trim()) as
    string | undefined;
const said = (args: Args, ...keys: string[]) => short(given(args, keys) ?? '');

const site = (args: Args) => {
  const url = said(args, 'url', 'site', 'domain', 'page');
  try {
    const { host, pathname } = new URL(url);
    return short(host.replace(/^www\./, '') + (pathname === '/' ? '' : decodeURI(pathname)));
  } catch {
    return url;
  }
};
/** A path on this computer. A file name on its own has no slash, and an address has more than its ending. */
const isPath = (text: string) =>
  /^(?:file:|[a-z]:[\\/]|[\\/~]|\.{1,2}[\\/])/i.test(text) ||
  /^[^\\/:]+\.(?:pdf|docx?|xlsx?|pptx?|csv|tsv|txt)$/i.test(text) ||
  (!/[\\/:]/.test(text) && !!languageOfFile(text));
const nameOf = (path = '') => short(path.split(/[\\/]/).pop() ?? '');
const file = (args: Args) => nameOf(given(args, ['path', 'file_path', 'file']));

const on = (what: string, where: string) => (where ? `${what} ${where}` : what);
const quoted = (text: string) => (text ? ` “${text}”` : '');

const line = (icon: IconName, ask: string, did: string): ToolLine => ({ icon, ask, did });

const guide = (args: Args) => {
  const name = said(args, 'source', 'name', 'skill');
  return line(
    'book',
    name ? `read the ${skillInWords(name)} guide` : 'read a guide',
    name ? `Read the ${skillInWords(name)} guide` : 'Read a guide'
  );
};

const CHANGES = ['update_doc', 'update_cell', 'save'];

const office = (args: Args, fallback: string) => {
  const name = file(args) || fallback;
  return CHANGES.includes(String(args.operation))
    ? line('edit', `change ${name}`, `Changed ${name}`)
    : line('file', `open ${name}`, `Opened ${name}`);
};

const searched = (args: Args) =>
  line(
    'search',
    `search the web for${quoted(said(args, 'query', 'q'))}`,
    `Searched the web for${quoted(said(args, 'query', 'q'))}`
  );

const ready = ({ tool_names: names }: Args) => {
  const sources = (Array.isArray(names) ? names : []).map((name) => String(name).split('__')[0]);
  const which =
    [...new Set(sources)]
      .map((source) => (source === 'chrome' ? 'the browser' : sourceName(source)))
      .join(' and ') || 'its tools';
  return line('plug', `get ${which} ready`, `Got ${which} ready`);
};

const make = (icon: IconName, what: string) => (args: Args) =>
  line(
    icon,
    `make ${what}${quoted(said(args, 'title'))}`,
    `Made ${what}${quoted(said(args, 'title'))}`
  );

/** Agents name a schedule by its title or by its id, which is the title and the time it was made. */
const nameOnly = (args: Args) => {
  const name = said(args, 'schedule');
  const [, title] = /^([a-z0-9]+(?:-[a-z0-9]+)*)-[a-z0-9]{8}$/.exec(name) ?? [];
  return title ? capital(words(title)) : name;
};

const LOOKS = ['color', 'accent', 'logo', 'headline'];

const KNOWN: Record<string, (args: Args) => ToolLine> = {
  make_document: make('file', 'the document'),
  make_post_images: (a) =>
    make('file', Array.isArray(a.slides) && a.slides.length > 1 ? 'the carousel' : 'the image')(a),
  make_video: make('file', 'the video'),
  make_design: make('file', 'the design'),
  brand_look: (a) =>
    said(a, 'website')
      ? line(
          'globe',
          `read the colors of ${said(a, 'website')}`,
          `Read the colors of ${said(a, 'website')}`
        )
      : LOOKS.some((key) => said(a, key))
        ? line('edit', 'set the brand’s look', 'Set the brand’s look')
        : line('file', 'look up the brand’s look', 'Looked up the brand’s look'),
  sum_up_chat: () =>
    line(
      'threads',
      'sum up the older part of this chat',
      'Summed up the older part of this chat, so there is room again'
    ),
  read_page: (a) => {
    const url = given(a, ['url']) ?? '';
    const what = isPath(url) ? nameOf(url) : site(a) || 'a web page';
    return line(isPath(url) ? 'file' : 'globe', `read ${what}`, `Read ${what}`);
  },
  web_scrape: (a) =>
    line('globe', `read ${site(a) || 'a web page'}`, `Read ${site(a) || 'a web page'}`),
  page_seo_check: (a) =>
    line('search', on('check the SEO of', site(a)), on('Checked the SEO of', site(a))),
  site_crawl: (a) =>
    line(
      'search',
      on('look through', site(a) || 'a site'),
      on('Looked through', site(a) || 'a site')
    ),
  ai_readiness_check: (a) =>
    line(
      'search',
      on('check how AI search reads', site(a) || 'a site'),
      on('Checked how AI search reads', site(a) || 'a site')
    ),
  ghost_url_check: () => line('search', 'look for made up links', 'Looked for made up links'),
  search_console_opportunities: () =>
    line('search', 'find quick wins in your search data', 'Found quick wins in your search data'),
  ads_waste_check: () => line('search', 'look for wasted ad spend', 'Looked for wasted ad spend'),
  find_public_contacts: (a) =>
    line(
      'search',
      on('look for public contacts on', site(a) || 'a site'),
      on('Looked for public contacts on', site(a) || 'a site')
    ),
  check_post: () => line('check', 'check the post', 'Checked the post'),
  campaign_links: () => line('link', 'make campaign links', 'Made campaign links'),
  shell: () => line('terminal', 'run a command on this computer', 'Ran a command on this computer'),
  execute_javascript: () => line('settings', 'run a small program', 'Ran a small program'),
  execute_typescript: () => line('settings', 'run a small program', 'Ran a small program'),
  write: (a) => line('file', on('write', file(a) || 'a file'), on('Wrote', file(a) || 'a file')),
  edit: (a) => line('edit', on('change', file(a) || 'a file'), on('Changed', file(a) || 'a file')),
  text_editor: (a) =>
    ['view', 'read'].includes(String(a.command))
      ? line('file', on('open', file(a) || 'a file'), on('Opened', file(a) || 'a file'))
      : line('edit', on('change', file(a) || 'a file'), on('Changed', file(a) || 'a file')),
  read_file: (a) =>
    line('file', on('open', file(a) || 'a file'), on('Opened', file(a) || 'a file')),
  tree: () => line('folder', 'look through the folder', 'Looked through the folder'),
  load: guide,
  load_skill: guide,
  save_skill: (a) =>
    line('book', on('save the skill', said(a, 'name')), on('Saved the skill', said(a, 'name'))),
  save_agent: (a) =>
    line('agents', on('save the agent', said(a, 'name')), on('Saved the agent', said(a, 'name'))),
  read_image: (a) => {
    const name = nameOf(given(a, ['source'])) || 'a picture';
    return line('file', `look at ${name}`, `Looked at ${name}`);
  },
  delegate: (a) => {
    const who = said(a, 'source', 'agent', 'subagent_type', 'name');
    return line(
      'agents',
      `hand work to ${who ? words(who) : 'another agent'}`,
      `Handed work to ${who ? words(who) : 'another agent'}`
    );
  },
  checklist: () => line('check', 'update the checklist', 'Updated the checklist'),
  offer_connection: () => line('plug', 'check the connections', 'Checked the connections'),
  start_thread: (a) =>
    line(
      'agents',
      `start a thread${quoted(said(a, 'title'))}`,
      `Started a thread${quoted(said(a, 'title'))}`
    ),
  keep_note: (a) =>
    line('memory', `keep this note: ${said(a, 'note')}`, `Kept a note: ${said(a, 'note')}`),
  drop_note: () => line('memory', 'delete a note', 'Deleted a note'),
  list_work: () => line('agents', 'look at your threads', 'Looked at your threads'),
  read_work: () => line('agents', 'read a thread', 'Read a thread'),
  tell_brandy: () => line('chat', 'pass this on to Brandy', 'Wrote a message for Brandy'),
  message_thread: () => line('talk', 'write to a thread', 'Wrote to a thread'),
  write_to_thread: (a) =>
    line('talk', `write to${quoted(said(a, 'thread'))}`, `Wrote to${quoted(said(a, 'thread'))}`),
  list_threads: () => line('agents', 'look at the threads', 'Looked at the threads'),
  read_thread: () => line('agents', 'read a thread', 'Read a thread'),
  schedule_task: (a) =>
    line(
      'automations',
      `schedule${quoted(said(a, 'title')) || ' a task'}`,
      `Scheduled${quoted(said(a, 'title')) || ' a task'}`
    ),
  list_schedules: () => line('automations', 'look at the schedule', 'Looked at the schedule'),
  change_schedule: (a) =>
    line(
      'automations',
      `change the schedule${quoted(nameOnly(a))}`,
      `Changed the schedule${quoted(nameOnly(a))}`
    ),
  delete_schedule: (a) =>
    line(
      'automations',
      `delete the schedule${quoted(nameOnly(a))}`,
      `Deleted the schedule${quoted(nameOnly(a))}`
    ),
  resolve_thread: (a) =>
    line(
      'check',
      a.reopen ? 'reopen a thread' : 'resolve a thread',
      a.reopen ? 'Reopened a thread' : 'Resolved a thread'
    ),
  set_reminder: (a) =>
    a.remove
      ? line('bell', 'remove a reminder', 'Removed a reminder')
      : line('bell', 'set a reminder', a.reminder ? 'Changed a reminder' : 'Set a reminder'),
  list_reminders: () => line('bell', 'look at the reminders', 'Looked at the reminders'),
  chatrecall: () => line('history', 'look through past jobs', 'Looked through past jobs'),
  remember: (a) =>
    line('memory', `remember this: ${said(a, 'text')}`, `Remembered: ${said(a, 'text')}`),
  forget: () => line('memory', 'forget something', 'Forgot something'),
  recall: () => line('memory', 'look up what it remembers', 'Looked up what it remembers'),
  show_chart: () => line('file', 'draw a chart', 'Drew a chart'),
  ...Object.fromEntries(
    ['chord', 'donut', 'map', 'mermaid', 'radar', 'sankey', 'treemap'].map((kind) => [
      `render_${kind}`,
      () => line('file', 'draw a chart', 'Drew a chart'),
    ])
  ),
  create_app: () => line('tools', 'build a small app', 'Built a small app'),
  iterate_app: () => line('tools', 'change a small app', 'Changed a small app'),
  delete_app: () => line('tools', 'delete a small app', 'Deleted a small app'),
  list_apps: () => line('tools', 'look at your small apps', 'Looked at your small apps'),
  docx_tool: (a) => office(a, 'a document'),
  pdf_tool: (a) => office(a, 'a PDF'),
  xlsx_tool: (a) => office(a, 'a spreadsheet'),
  search_available_extensions: () => line('tools', 'look for a tool', 'Looked for a tool'),
  enable_tools: ready,
  open_tools: ready,
  manage_extensions: () => line('tools', 'turn a tool on or off', 'Turned a tool on or off'),
  web_search: searched,
  search_web: searched,
  search_news: (a) =>
    line(
      'search',
      `look for news about${quoted(said(a, 'query'))}`,
      `Looked for news about${quoted(said(a, 'query'))}`
    ),
};

const BROWSER: Record<string, (args: Args) => ToolLine> = {
  open: (a) => line('globe', `open ${site(a)} in the browser`, `Opened ${site(a)} in the browser`),
  read: (a) =>
    a.find
      ? line(
          'search',
          `look for${quoted(said(a, 'find'))} on the page`,
          `Looked for${quoted(said(a, 'find'))} on the page`
        )
      : line('globe', 'read the page', 'Read the page'),
  click: () => line('globe', 'click on the page', 'Clicked on the page'),
  type: (a) =>
    line(
      'edit',
      `type${quoted(said(a, 'text'))} in the browser`,
      `Typed${quoted(said(a, 'text'))} in the browser`
    ),
  press: (a) =>
    line(
      'globe',
      `press ${said(a, 'key')} in the browser`,
      `Pressed ${said(a, 'key')} in the browser`
    ),
  scroll: () => line('globe', 'scroll the page', 'Scrolled the page'),
  look: () => line('globe', 'look at the page', 'Looked at the page'),
  attach: (a) => line('clip', `add ${file(a)} to the page`, `Added ${file(a)} to the page`),
  sign_in: () => line('key', 'sign in with your saved login', 'Signed in with your saved login'),
  tabs: () => line('globe', 'check its tabs in the browser', 'Checked its tabs in the browser'),
  close: () => line('globe', 'close a tab in the browser', 'Closed a tab in the browser'),
};

const OURS = new Set([
  'marketing',
  'threads',
  'buddy',
  'search',
  'developer',
  'summon',
  'memory',
  'apps',
  'autovisualiser',
  'chatrecall',
  'extensionmanager',
  'computercontroller',
  'code_execution',
]);

/** What the engine calls a step that the model wrote in a way nobody can read. It tries again then. */
const GARBLED = 'error';

export function toolLine(name: string, args: Args = {}): ToolLine {
  if (name === GARBLED) return line('tools', 'finish this step', 'Tried this step');
  const cut = name.lastIndexOf('__');
  const tool = name.slice(cut === -1 ? 0 : cut + 2);
  const source = cut === -1 ? '' : name.slice(0, cut);
  if (source === 'chrome' && BROWSER[tool]) return BROWSER[tool](args);
  const ours = !source || OURS.has(source);
  if (ours && KNOWN[tool]) return KNOWN[tool](args);

  const first = Object.values(args).find((value) => typeof value === 'string' && value.trim());
  const detail = first ? `: ${short(String(first))}` : '';
  return {
    icon: 'tools',
    ask: `use ${words(tool)}${detail}`,
    did: `${capital(words(tool))}${detail}`,
    via: ours ? undefined : sourceName(source),
  };
}
