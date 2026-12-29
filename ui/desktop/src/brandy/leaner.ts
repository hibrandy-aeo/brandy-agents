/**
 * Says the same to a model in fewer words. The engine describes itself for programmers, in every
 * request and with no setting for it. What a request carries costs money or the user's allowance
 * online, and time on their computer.
 */
type Json = Record<string, unknown>;

const HEAD = '# Extensions\n\nExtensions provide additional tools and context';

/** Parts of the engine's text, from the first of these words to the last, and what is enough. */
const PARTS: [from: string, to: string, instead: string][] = [
  [HEAD, 'The currently active extensions are below.', '# Your tools'],
  [' Each of these extensions provides tools that', 'that are in your tool specification.', ''],
  ['\n\n## apps\n', 'iterate on custom HTML/CSS/JavaScript apps.', ''],
  ['\n\n## chatrecall\n', 'get first and last messages of a specific session', ''],
  ['\n\n## developer\n', 'always use `python3` instead of `python`.', ''],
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
  /^(apps__|chatrecall__|extensionmanager__|delegate$|marketing__(offer_connection|checklist|write_to_thread|save_\w+)$)/;
const HELPER = 'You are a specialist marketing agent inside Brandy Agents.';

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

function shorterTools(tools: Json[], isHelper: boolean): Json[] {
  const isOffered = ({ name }: Json) =>
    !NOT_OFFERED.has(String(name)) && !(isHelper && NOT_FOR_HELPERS.test(String(name)));
  return tools.flatMap((tool) => {
    if (Array.isArray(tool.functionDeclarations)) {
      const functionDeclarations = shorterTools(tool.functionDeclarations as Json[], isHelper);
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

/** Leaves everything as it is that is not a question for a model. */
export function leaner(request: string): string {
  if (!request.includes('"tools"')) return request;
  const ask = JSON.parse(request) as Json;
  if (!Array.isArray(ask.tools)) return request;
  const { tools, ...rest } = ask;
  return JSON.stringify({
    ...(JSON.parse(JSON.stringify(rest), (_key, value) =>
      typeof value === 'string' ? shorterText(value) : value
    ) as Json),
    tools: shorterTools(tools as Json[], request.includes(HELPER)),
  });
}
