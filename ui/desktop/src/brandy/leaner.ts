/**
 * Says the same to a model in fewer words. The engine describes itself for programmers, in every
 * request and with no setting for it. What a request carries costs money or the user's allowance
 * online, and time on their computer.
 */
import { OWN_TOOLS } from './ownTools';

type Json = Record<string, unknown>;

const HEAD = '# Extensions\n\nExtensions provide additional tools and context';

/** Parts of the engine's text, from the first of these words to the last, and what is enough. */
const PARTS: [from: string, to: string, instead: string][] = [
  [HEAD, 'The currently active extensions are below.', '# Your tools'],
  [' Each of these extensions provides tools that', 'that are in your tool specification.', ''],
  ['\n\n## apps\n', 'iterate on custom HTML/CSS/JavaScript apps.', ''],
  ['\n\n## chatrecall\n', 'get first and last messages of a specific session', ''],
  // What the engine says on a Mac or Linux, and on Windows.
  ['\n\n## developer\n', 'always use `python3` instead of `python`.', ''],
  ['\n\n## developer\n', 'Test and verify as appropriate.', ''],
  ['\n\n### Global Hints\n', 'These are my global goose hints.', ''],
  [
    '\n\n## autovisualiser\n',
    'bar charts for data visualization',
    '\n\n## autovisualiser\n\nCharts inside the chat, for numbers that are easier to see than to read.',
  ],
  [
    '\n\n## summon\n',
    'instructions into your own context):\n\nAgents:',
    '\n\n## Your agents\n\nHand work to them with delegate. Always use one that the user names.\n',
  ],
  ['\n\nWhen to call a subagent (one of [', 'into your own context.', ''],
];

/** Kept short, because these are in every request. */
interface Words {
  description: string;
  /** Only these are offered, with these words. */
  parameters: Record<string, string>;
}

const WORDS: Record<string, Words> = {
  delegate: {
    description:
      'Give a task to one of your agents, who works on it alone and returns the result. It knows only what you write here. Start parts that do not wait for each other in one go.',
    parameters: {
      source: 'Name of the agent',
      instructions: 'The whole task: the brand, the goal, the audience and the output you want',
      resume:
        'ID of an agent that failed or was stopped, to let it go on. Not together with source',
    },
  },
  load_skill: {
    description: 'Open a skill from your list, then follow it.',
    parameters: { name: 'Its name. "name/path" opens a file that belongs to it' },
  },
  read_image: {
    description: 'Look at a picture (png, jpeg, gif, webp).',
    parameters: { source: 'File on this computer, or web address' },
  },
  tree: {
    description: 'List what is in a folder.',
    parameters: { path: '', depth: '' },
  },
  enable_tools: {
    description:
      'Turn on tools that your instructions only list by name. You can call them in your next step.',
    parameters: { tool_names: 'Exact names, all that the job needs' },
  },
  chatrecall__chatrecall: {
    description:
      "Search the user's past chats (query), or read the start and end of one (session_id). Use it when the user refers to an earlier chat.",
    parameters: {
      query: 'Several words that may have been used',
      session_id: '',
      limit: 'Default 10',
      after_date: 'ISO 8601',
      before_date: 'ISO 8601',
    },
  },
  apps__create_app: {
    description:
      'Build a small app, such as a calculator or a tracker. It opens in a window of its own.',
    parameters: { prd: 'What the app does and shows' },
  },
  apps__iterate_app: {
    description: 'Change a small app that exists.',
    parameters: { name: '', feedback: 'What to change' },
  },
  apps__list_apps: { description: 'List the small apps.', parameters: {} },
};

/** Which shell it is differs between computers. */
function shellWords(description: string): Words | undefined {
  const shell = /Commands run under `(.+?)`/.exec(description)?.[1];
  if (!shell) return undefined;
  const oneLine = shell === 'cmd' ? ' Write it on one line, and join commands with &.' : '';
  return {
    description: `Run a command in the working folder, in the syntax of ${shell}.${oneLine}`,
    parameters: { command: '', timeout_secs: 'Stops it after so many seconds' },
  };
}

const wordsFor = ({ name, description }: Json) =>
  name === 'shell' ? shellWords(String(description)) : WORDS[String(name)];

/** Reads into the chat what an agent would do, which costs more than to let the agent work. */
const NOT_OFFERED = new Set(['load']);

/** What a specialist who works for another agent has no use for. */
const NOT_FOR_HELPERS =
  /^(apps__|chatrecall__|extensionmanager__|delegate$|marketing__(offer_connection|checklist|write_to_thread|\w+_reminders?|save_\w+)$)/;
const HELPER = 'You are a specialist marketing agent inside Brandy Agents.';
/** An agent in a thread does the work itself: one more agent would read everything again. */
const NOT_FOR_THREADS = /^(apps__|chatrecall__|delegate$)/;
/** See TEAM_ROLE. */
const THREAD = 'who leads the team, gave you this work in a thread of its own.';
const AGENTS = '\n\n## Your agents\n';

/** The engine lists the tools here that a model has to turn on before it can use them. */
const NAMES = /(MCP tools available to enable: )(.*?)(\. Call enable_tools[^\n]*)/;
const OURS = new Set(['autovisualiser', ...OWN_TOOLS.map((tool) => tool.split('__')[0])]);

const NAMED = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
const VALUES = new Set(['default', 'enum', 'const', 'examples', 'required']);

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

const mapValues = (object: Json, change: (value: unknown) => unknown): Json =>
  Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(value)]));

/** Without the titles that programs give to every field, and that only repeat its name. */
function plain(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(plain);
  if (!isObject(schema)) return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key, value]) => key !== '$schema' && !(key === 'title' && !isObject(value)))
      .map(([key, value]) => {
        if (VALUES.has(key)) return [key, value];
        return [key, NAMED.has(key) && isObject(value) ? mapValues(value, plain) : plain(value)];
      })
  );
}

function withWords(schema: Json, words: Words['parameters']): Json {
  const all = (schema.properties ?? {}) as Record<string, Json>;
  const required = ((schema.required ?? []) as string[]).filter((name) => name in words);
  return {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(words).map(([name, description]) => {
        const { type, items } = all[name];
        return [
          name,
          {
            type: Array.isArray(type) ? type[0] : type,
            ...(items ? { items } : {}),
            ...(description && { description }),
          },
        ];
      })
    ),
    ...(required.length > 0 && { required }),
  };
}

/** The engine may one day want something else from a tool. Then its own words are right. */
const fits = (schema: Json, { parameters }: Words) =>
  Object.keys(parameters).every((name) => name in ((schema.properties ?? {}) as Json)) &&
  ((schema.required ?? []) as string[]).every((name) => name in parameters);

/** Each service has another name for what a tool takes. */
const SCHEMAS = ['parameters', 'input_schema', 'parametersJsonSchema'];

function shorterTool(tool: Json): Json {
  const key = SCHEMAS.find((name) => isObject(tool[name]));
  if (!key) return tool;
  const schema = tool[key] as Json;
  const words = wordsFor(tool);
  if (!words || !fits(schema, words)) return { ...tool, [key]: plain(schema) };
  return { ...tool, description: words.description, [key]: withWords(schema, words.parameters) };
}

function shorterTools(tools: Json[], leftOut: RegExp[]): Json[] {
  const isOffered = ({ name }: Json) =>
    !NOT_OFFERED.has(String(name)) && !leftOut.some((names) => names.test(String(name)));
  return tools.flatMap((tool) => {
    if (Array.isArray(tool.functionDeclarations)) {
      const functionDeclarations = shorterTools(tool.functionDeclarations as Json[], leftOut);
      return [{ ...tool, functionDeclarations }];
    }
    if (isObject(tool.function)) {
      return isOffered(tool.function) ? [{ ...tool, function: shorterTool(tool.function) }] : [];
    }
    return isOffered(tool) ? [shorterTool(tool)] : [];
  });
}

function shorterText(text: string): string {
  const start = text.indexOf(HEAD);
  if (start < 0) return text;
  return PARTS.reduce((rest, [from, to, instead]) => {
    const begin = rest.indexOf(from, start);
    const end = begin < 0 ? -1 : rest.indexOf(to, begin);
    return end < 0 ? rest : rest.slice(0, begin) + instead + rest.slice(end + to.length);
  }, text);
}

/** From this heading to the next one, or to the list of tools. */
function cutPart(text: string, heading: string): [rest: string, part: string] {
  const start = text.indexOf(heading);
  if (start < 0) return [text, ''];
  const ends = ['\n\n## ', '\n\n# ', '\n# ', '\n\nMCP tools available to enable: ']
    .map((next) => text.indexOf(next, start + heading.length))
    .filter((at) => at > 0);
  const end = Math.min(...ends, text.length);
  return [text.slice(0, start) + text.slice(end), text.slice(start + heading.length, end)];
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const firstSentence = (part: string) =>
  /### Instructions\s+([^\n]{10,160}?[.!?])(?=\s|$)/.exec(part)?.[1] ?? '';

/**
 * A connected service brings up to a hundred names of tools and a page about itself. Until somebody
 * in the chat mentions the service, its name is enough. To turn it on is to mention it.
 */
function shorterServices(text: string, chat: string): string {
  const names = NAMES.exec(text)?.[2].split(', ') ?? [];
  const all = new Set(names.map((name) => name.split('__')[0]).filter((name) => !OURS.has(name)));
  const quiet = [...all].filter((name) => !chat.includes(letters(name)));
  if (quiet.length === 0) return text;
  let rest = text;
  const services = quiet.map((name) => {
    const [without, part] = cutPart(rest, `\n\n## ${name}\n`);
    rest = without;
    const about = firstSentence(part);
    return about ? `${name} (${about})` : name;
  });
  const kept = names.filter((name) => !quiet.includes(name.split('__')[0])).join(', ');
  return rest.replace(
    NAMES,
    (_all, before: string, _names, after: string) =>
      `${before}${kept}${after} More connected services: ${services.join(', ')}. When a job needs one, call enable_tools with its name, and its tools are listed here.`
  );
}

/** Most jobs never need the browser, so until one turns it on, a single name stands for its tools. */
const BROWSER = /^chrome__/;
const BROWSER_USED = /chrome(open|read|click|type|press|scroll|look|attach|tabs|close|signin)/;

const withBrowserName = (text: string) =>
  text.replace(
    NAMES,
    (_all, before: string, names: string, after: string) =>
      `${before}${[...names.split(', ').filter(Boolean), 'chrome__open'].join(', ')}${after}`
  );

const isInstructions = ({ role }: Json) => role === 'system' || role === 'developer';

/** What was said and done in the chat, without the instructions. */
function chatOf(ask: Json): string {
  const items = (ask.input ?? ask.messages ?? ask.contents) as unknown;
  if (!Array.isArray(items)) return letters(JSON.stringify(items ?? ''));
  return letters(JSON.stringify((items as Json[]).filter((item) => !isInstructions(item))));
}

/** Leaves everything as it is that is not a question for a model. */
export function leaner(request: string, { browserLater = false } = {}): string {
  if (!request.includes('"tools"')) return request;
  const ask = JSON.parse(request) as Json;
  if (!Array.isArray(ask.tools)) return request;
  const { tools, ...rest } = ask;
  const inThread = request.includes(THREAD);
  const leftOut = request.includes(HELPER)
    ? NOT_FOR_HELPERS
    : inThread
      ? NOT_FOR_THREADS
      : undefined;
  let chat: string | undefined;
  const chatText = () => (chat ??= chatOf(ask));
  const hidesBrowser =
    browserLater &&
    request.includes('"chrome__open"') &&
    request.includes('"enable_tools"') &&
    NAMES.test(request);
  const shorter = (text: string) => {
    const short = shorterText(text);
    const alone = inThread && short !== text ? cutPart(short, AGENTS)[0] : short;
    if (!NAMES.test(alone)) return alone;
    const lean = shorterServices(alone, chatText());
    return hidesBrowser ? withBrowserName(lean) : lean;
  };
  const later = hidesBrowser && !BROWSER_USED.test(chatText()) ? [BROWSER] : [];
  return JSON.stringify({
    ...(JSON.parse(JSON.stringify(rest), (_key, value) =>
      typeof value === 'string' ? shorter(value) : value
    ) as Json),
    tools: shorterTools(tools as Json[], [...(leftOut ? [leftOut] : []), ...later]),
  });
}
