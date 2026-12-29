import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { leaner } from '../leaner';
import { TEAM_ROLE } from '../../components/brandy/threads/role';
import engine from './fixtures/engineRequest.json';

type Tool = { name: string; description: string; parameters: Record<string, unknown> };

const ask = (instructions = engine.instructions, tools: unknown[] = engine.tools) => ({
  model: 'gpt-6.3-astra',
  input: [
    { role: 'system', content: [{ type: 'input_text', text: instructions }] },
    { role: 'user', content: [{ type: 'input_text', text: 'Hi' }] },
  ],
  tools,
});
const lean = (request: object) => JSON.parse(leaner(JSON.stringify(request)));
const instructions = lean(ask()).input[0].content[0].text as string;
const tools = Object.fromEntries((lean(ask()).tools as Tool[]).map((tool) => [tool.name, tool]));

describe('the instructions', () => {
  it('leave out what the engine tells programmers', () => {
    expect(instructions).not.toMatch(/python3|codebase|subagent|dynamically|render_treemap/);
    expect(instructions).not.toMatch(/^## (apps|chatrecall|developer)$/m);
  });

  it('keep what belongs to this app and this user', () => {
    for (const kept of [
      'You are Brandy, the marketing manager',
      '- seo-audit: ',
      '• SEO Specialist — ',
      '## marketing\n\n### Instructions\nMarketing tools that run on this computer.',
      '## memory\n\n### Instructions\nYou remember nothing',
      'MCP tools available to enable: autovisualiser__render_donut',
      '# Guardrails\n\nThe user set these rules.',
    ]) {
      expect(instructions).toContain(kept);
    }
  });

  it('leave out what the engine says on Windows too', () => {
    const windows =
      '# Extensions\n\nExtensions provide additional tools and context x\n\n## developer\n\nprefer findstr. Test and verify as appropriate.\n\n## marketing\n';
    const text = lean(ask(windows)).input[0].content[0].text;
    expect(text).not.toContain('findstr');
    expect(text).toContain('## marketing');
  });

  it('are 3,500 characters shorter', () => {
    expect(instructions.length).toBeLessThan(engine.instructions.length - 3500);
  });

  it('stay as they are when the engine says something else', () => {
    const text = 'You are Brandy.\n\n## developer\n\nSomething new.';
    expect(lean(ask(text)).input[0].content[0].text).toBe(text);
  });

  it('are found in the engine as they are looked for here', () => {
    const source = ['summon.rs', 'apps.rs', 'chatrecall.rs', 'developer/mod.rs']
      .map((file) => path.join('../../crates/goose/src/agents/platform_extensions', file))
      .map((file) => readFileSync(file, 'utf8'))
      .join('');
    for (const words of [
      'When to call a subagent (one of [',
      'iterate on custom HTML/CSS/JavaScript apps.',
      'Commands run under `{shell}`',
      'get first and last messages of a specific session',
      'always use `python3` instead of `python`.',
    ]) {
      expect(source).toContain(words);
    }
  });
});

describe('connected services', () => {
  const text =
    '## marketing\n\n### Instructions\nOurs.\n\n## crm\n\ncrm supports resources.\n\n### Instructions\nKeeps the customers. Then a page about it.\n\n## search\n\nMCP tools available to enable: chrome__open, crm__add, crm__find, google_drive__list. Call enable_tools with exact tool_names before using them. More.\n\n# Guardrails';
  const told = (...input: object[]) =>
    JSON.parse(
      leaner(JSON.stringify({ input: [{ role: 'system', content: text }, ...input], tools: [] }))
    ).input[0].content as string;

  it('are only named as long as nobody mentions them', () => {
    const short = told({ role: 'user', content: 'Write a post' });
    expect(short).toContain('to enable: chrome__open. Call enable_tools');
    expect(short).toContain('More connected services: crm (Keeps the customers.), google_drive.');
    expect(short).not.toMatch(/crm__|google_drive__|a page about it/);
    expect(short).toContain('Ours.\n\n## search');
    expect(short).toContain('# Guardrails');
  });

  it('show their tools once somebody does', () => {
    const drive = told({ role: 'user', content: 'Look in my Google Drive' });
    expect(drive).toContain('chrome__open, google_drive__list. Call');
    expect(drive).toContain('More connected services: crm');
    const asked = told(
      { role: 'user', content: 'Who are my customers?' },
      { type: 'function_call', name: 'enable_tools', arguments: '{"tool_names":["crm"]}' }
    );
    expect(asked).toContain('crm__add, crm__find');
    expect(asked).toContain('a page about it');
  });
});

describe('the browser', () => {
  const tool = (name: string) => ({ type: 'function', function: { name, parameters: {} } });
  const request = (known: string, ...messages: object[]) =>
    JSON.stringify({
      messages: [
        {
          role: 'system',
          content: `MCP tools available to enable: ${known}. Call enable_tools with exact tool_names.`,
        },
        { role: 'user', content: 'Write a post' },
        ...messages,
      ],
      tools: ['chrome__open', 'chrome__click', 'enable_tools', 'write'].map(tool),
    });
  const sent = (text: string, browserLater = true) => {
    const { messages, tools: all } = JSON.parse(leaner(text, { browserLater }));
    const names = all.map((one: { function: { name: string } }) => one.function.name);
    return { names, told: messages[0].content as string };
  };

  it('is one name until a job turns it on', () => {
    const { names, told } = sent(request(''));
    expect(names).toEqual(['enable_tools', 'write']);
    expect(told).toContain('to enable: chrome__open. Call enable_tools');
  });

  it('comes with all its tools then, and what was said before stays the same', () => {
    const used = request('', { role: 'tool', content: '{"enabled":["chrome__open"]}' });
    expect(sent(used).names).toEqual(['chrome__open', 'chrome__click', 'enable_tools', 'write']);
    expect(sent(used).told).toBe(sent(request('')).told);
  });

  it('is left alone where the tools are put in place later', () => {
    expect(sent(request(''), false).names).toContain('chrome__click');
  });
});

describe('the tools', () => {
  it('take half the room', () => {
    const size = JSON.stringify(Object.values(tools)).length;
    expect(size).toBeLessThan(JSON.stringify(engine.tools).length / 2);
  });

  it('say only what a marketing job needs', () => {
    expect(tools.delegate.parameters).toEqual({
      type: 'object',
      properties: {
        source: { type: 'string', description: 'Name of the agent' },
        instructions: { type: 'string', description: expect.any(String) },
        resume: { type: 'string', description: expect.any(String) },
      },
    });
    expect(tools.enable_tools.parameters).toMatchObject({
      properties: { tool_names: { type: 'array', items: { type: 'string' } } },
      required: ['tool_names'],
    });
    expect(tools.load).toBeUndefined();
  });

  it('say which shell this computer has, and what is special about it', () => {
    const shell = (engineSays: string) =>
      lean(
        ask('', [{ ...engine.tools.find(({ name }) => name === 'shell'), description: engineSays }])
      ).tools[0].description;
    expect(tools.shell.description).toContain('in the syntax of bash.');
    expect(shell('Commands run under `cmd` (set GOOSE_SHELL).')).toContain('on one line');
    expect(shell('Something new.')).toBe('Something new.');
  });

  it('keep the words of the engine when it wants something else from them', () => {
    const changed = {
      name: 'tree',
      description: 'New',
      parameters: { type: 'object', properties: { folder: {} }, required: ['folder'] },
    };
    expect(lean(ask('', [changed])).tools).toEqual([changed]);
  });

  it('of a connected service lose their titles but no field', () => {
    const tool = {
      name: 'crm__add',
      description: 'Add',
      parameters: {
        $schema: 'x',
        title: 'AddParams',
        type: 'object',
        properties: {
          title: { title: 'Title', type: 'string' },
          who: { $ref: '#/$defs/Who' },
          kind: { enum: ['title'], default: { title: 'a' } },
        },
        $defs: { Who: { title: 'Who', type: 'object', properties: { name: { title: 'Name' } } } },
        required: ['title'],
      },
    };
    expect(lean(ask('', [tool])).tools[0].parameters).toEqual({
      type: 'object',
      properties: {
        title: { type: 'string' },
        who: { $ref: '#/$defs/Who' },
        kind: { enum: ['title'], default: { title: 'a' } },
      },
      $defs: { Who: { type: 'object', properties: { name: {} } } },
      required: ['title'],
    });
  });

  it.each([
    ['OpenAI chat', (tool: Tool) => ({ type: 'function', function: tool })],
    ['Claude', ({ parameters, ...tool }: Tool) => ({ ...tool, input_schema: parameters })],
    ['Gemini', (tool: Tool) => ({ functionDeclarations: [tool] })],
  ])('are found where %s has them', (_name, form) => {
    const tree = engine.tools.find(({ name }) => name === 'tree') as unknown as Tool;
    const [told] = lean({ messages: [], tools: [form(tree)] }).tools;
    expect(JSON.stringify(told)).toContain('List what is in a folder.');
  });

  it('of an agent who works for another one are only those for the work itself', () => {
    const text = 'You are a specialist marketing agent inside Brandy Agents. Work on it alone.';
    const names = [
      ...engine.tools,
      { name: 'marketing__checklist' },
      { name: 'marketing__read_page' },
    ];
    expect(lean(ask(text, names)).tools.map(({ name }: Tool) => name)).toEqual([
      'edit',
      'enable_tools',
      'load_skill',
      'read_image',
      'shell',
      'tree',
      'write',
      'marketing__read_page',
    ]);
  });
});

it('gives an agent in a thread no further agents', () => {
  const text = `${engine.instructions}\n\n${TEAM_ROLE}`;
  const sent = lean(ask(text));
  const names = sent.tools.map(({ name }: Tool) => name);
  expect(names).not.toContain('delegate');
  expect(names).toContain('write');
  expect(sent.input[0].content[0].text).not.toContain('SEO Specialist');
  expect(sent.input[0].content[0].text).toContain('## marketing');
});

it('leaves everything else alone', () => {
  for (const other of ['', 'not json', '{"input":"Hi"}', '{"tools":null}']) {
    expect(leaner(other)).toBe(other);
  }
});
