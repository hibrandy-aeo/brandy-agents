import { describe, expect, it } from 'vitest';
import { bringLater } from '../toolsLater';

type Json = Record<string, unknown>;

const tool = (name: string): Json => ({ type: 'function', name });
const instructions = (own = '', known = '') => ({
  role: 'system',
  content: [
    { type: 'input_text', text: 'Make videos with marketing__make_video.' },
    {
      type: 'input_text',
      text: `${own}MCP tools available to enable: ${known}. Call enable_tools with exact tool_names.`,
    },
  ],
});
const user = (text: string) => ({ role: 'user', content: [{ type: 'input_text', text }] });
const call = (id: string, name: string, args: Json = {}) => ({
  type: 'function_call',
  call_id: id,
  name,
  arguments: JSON.stringify(args),
});
const result = (id: string, output: string) => ({
  type: 'function_call_output',
  call_id: id,
  output,
});

const OWN = [
  'enable_tools',
  'load_skill',
  'marketing__read_page',
  'marketing__make_video',
  'marketing__site_crawl',
  'threads__list_schedules',
  'threads__schedule_task',
].map(tool);

const short = (input: Json[]) =>
  input.map(({ type, role, tools }) =>
    tools ? (tools as Json[]).map(({ name }) => name) : (type ?? role)
  );
const namesIn = (tools: Json[]) => tools.map(({ name }) => name);

describe('tools that only some jobs need', () => {
  it('are known by name, together with those of connected services', () => {
    const placed = bringLater(OWN, [instructions('', 'canva__find, canva__make'), user('Hi')]);
    expect(namesIn(placed.tools)).toEqual(['enable_tools', 'load_skill', 'marketing__read_page']);
    expect((placed.input[0].content as Json[])[1].text).toBe(
      'MCP tools available to enable: canva__find, canva__make, marketing__make_video, marketing__site_crawl, threads__list_schedules, threads__schedule_task. Call enable_tools with exact tool_names.'
    );
    expect(short(placed.input)).toEqual(['system', 'user']);
  });

  it('come in where a guide names them, and leave what was before as it is', () => {
    const before = [instructions(), user('Check my site')];
    const first = bringLater(OWN, before);
    const read = [
      call('1', 'load_skill', { name: 'seo-audit' }),
      call('2', 'marketing__read_page'),
      result('1', 'Run `marketing__site_crawl` on the site.'),
      result('2', 'A page'),
    ];
    const second = bringLater(OWN, [...before, ...read]);
    expect(second.tools).toEqual(first.tools);
    expect(second.input.slice(0, 2)).toEqual(first.input);
    expect(short(second.input).slice(2)).toEqual([
      'function_call',
      'function_call',
      'function_call_output',
      'function_call_output',
      ['marketing__site_crawl'],
    ]);
    const crawled = [call('3', 'marketing__site_crawl'), result('3', 'Ten pages')];
    const third = bringLater(OWN, [...before, ...read, ...crawled]);
    expect(third.input).toEqual([...second.input, ...crawled]);
  });

  it('are there from the start for the agent whose work they are', () => {
    const own = 'Whole site: `marketing__site_crawl`. ';
    const placed = bringLater(OWN, [instructions(own), user('Hi')]);
    expect(short(placed.input)).toEqual(['system', ['marketing__site_crawl'], 'user']);
    expect(placed.tools).toEqual(bringLater(OWN, [instructions()]).tools);
  });

  it('come in together when they are used together', () => {
    const { input } = bringLater(OWN, [
      instructions(),
      user('Every Monday'),
      call('1', 'enable_tools', { tool_names: ['threads__schedule_task'] }),
      result('1', '{"enabled":["threads__schedule_task"]}'),
    ]);
    expect(short(input).at(-1)).toEqual(['threads__schedule_task', 'threads__list_schedules']);
  });

  it('of the browser are one name, and come in together', () => {
    const own = [...OWN, tool('chrome__open'), tool('chrome__click')];
    const placed = bringLater(own, [instructions(), user('Hi')]);
    const said = (placed.input[0].content as Json[])[1].text;
    expect(said).toContain('chrome__open');
    expect(said).not.toContain('chrome__click');
    const asked = bringLater(own, [
      instructions(),
      user('Hi'),
      call('1', 'enable_tools', { tool_names: ['chrome__open'] }),
      result('1', '{"enabled":["chrome__open"]}'),
    ]);
    expect(short(asked.input).flat()).toEqual(
      expect.arrayContaining(['chrome__open', 'chrome__click'])
    );
  });

  it('of a service come in where they were turned on, not where they were first mentioned', () => {
    const tools = [...OWN, tool('canva__find')];
    const input = [
      instructions('', 'canva__find, canva__make'),
      user('Use canva__find'),
      call('1', 'enable_tools', { tool_names: ['canva__find', 'marketing__read_page'] }),
      result('1', '{"enabled":["canva__find","marketing__read_page"]}'),
      call('2', 'canva__find'),
      result('2', 'Two designs'),
    ];
    const placed = bringLater(tools, input);
    expect(short(placed.input)).toEqual([
      'system',
      'user',
      'function_call',
      'function_call_output',
      ['canva__find'],
      'function_call',
      'function_call_output',
    ]);
    expect(namesIn(placed.tools)).toEqual(['enable_tools', 'load_skill', 'marketing__read_page']);
    // A summary took the place of the step that turned it on.
    const [start, , , , ...rest] = input;
    expect(namesIn(bringLater(tools, [start, ...rest]).tools)).toContain('canva__find');
  });

  it('are all there at once when the agent has no way to turn them on', () => {
    const tools = OWN.slice(1);
    const input = [instructions(), user('Hi')];
    expect(bringLater(tools, input)).toEqual({ tools, input, later: new Set() });
    const plain = [{ role: 'system', content: [{ type: 'input_text', text: 'Hello' }] }];
    expect(bringLater(OWN, plain).tools).toEqual(OWN);
  });
});
