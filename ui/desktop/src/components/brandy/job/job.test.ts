import { describe, expect, it } from 'vitest';
import type { Message } from '../../../types/message';
import { buildStepMessages } from '../workflows/compile';
import { BUILT_IN_WORKFLOWS } from '../workflows/library';
import { conversationText, headingOf, splitAnswer, stepDocuments } from './documents';
import { toolLine } from './toolLine';

const message = (role: 'user' | 'assistant', text: string, id = text.slice(0, 8)): Message => ({
  id,
  role,
  created: 1,
  content: [{ type: 'text', text }],
  metadata: { agentVisible: true, userVisible: true },
});

const long = (title: string) => `# ${title}\n\n${'Useful words for the reader. '.repeat(30)}`;

describe('documents', () => {
  it('keeps the greeting out of the document', () => {
    const { say, body } = splitAnswer(`Here is your plan.\n\n${long('Launch plan')}`);
    expect(say).toBe('Here is your plan.');
    expect(headingOf(body)).toBe('Launch plan');
    expect(splitAnswer('Just a sentence.')).toEqual({ say: '', body: 'Just a sentence.' });
  });

  it('finds what each step made, and counts a repeated step from the last time', () => {
    const workflow = BUILT_IN_WORKFLOWS[0];
    const [first, second] = buildStepMessages(workflow, {}, []);
    const documents = stepDocuments(workflow, [
      message('user', first),
      message('assistant', long('Old')),
      message('user', first),
      message('assistant', long('New'), 'new'),
      message('assistant', 'Anything else?'),
      message('user', second),
    ]);
    expect(documents[0]).toMatchObject({ messageId: 'new', title: workflow.steps[0].title });
    expect(headingOf(documents[0]!.text)).toBe('New');
    expect(documents.slice(1).every((document) => document === undefined)).toBe(true);
  });

  it('writes the whole job as one text', () => {
    const text = conversationText('Coffee', [message('user', 'Hi'), message('assistant', 'Hello')]);
    expect(text).toBe('# Coffee\n\n**You:** Hi\n\nHello');
  });
});

describe('tool lines', () => {
  it('says what an agent does in plain words', () => {
    expect(toolLine('marketing__read_page', { url: 'https://www.example.com/' }).did).toBe(
      'Read example.com'
    );
    for (const url of ['C:\\Work\\Q4 plan.xlsx', 'file:///home/sam/Q4 plan.xlsx', 'Q4 plan.xlsx']) {
      const read = toolLine('marketing__read_page', { url });
      expect([read.icon, read.did]).toEqual(['file', 'Read Q4 plan.xlsx']);
    }
    expect(toolLine('marketing__read_page', { url: 'https://example.com/a.pdf' }).icon).toBe(
      'globe'
    );
    expect(toolLine('developer__shell', { command: 'ls' }).ask).toBe(
      'run a command on this computer'
    );
    expect(toolLine('developer__write', { path: 'C:\\Work\\plan.md' }).did).toBe('Wrote plan.md');
    expect(toolLine('load_skill', { name: 'brand-setup' }).did).toBe('Read the brand setup guide');
    expect(toolLine('load_skill', { name: 'ai-search-audit' }).did).toBe(
      'Read the AI search audit guide'
    );
    expect(toolLine('marketing__brand_look').did).toBe('Looked up the brand’s look');
    expect(toolLine('marketing__brand_look', { color: '#123456' }).did).toBe(
      'Set the brand’s look'
    );
    expect(
      toolLine('threads__delete_schedule', { schedule: 'monday-post-ideas-my840ls1' }).ask
    ).toBe('delete the schedule “Monday post ideas”');
    const deep = `C:\\Users\\Sam\\${'Tea shop posts\\'.repeat(6)}spring.png`;
    expect(toolLine('read_image', { source: deep }).did).toBe('Looked at spring.png');
    expect(
      toolLine('computercontroller__xlsx_tool', { path: 'a.xlsx', operation: 'save' }).ask
    ).toBe('change a.xlsx');
  });

  it('says which connected tools it gets ready, each once', () => {
    const tool_names = ['producthunt__get_launch', 'producthunt__vote', 'canva__make_design'];
    expect(toolLine('enable_tools', { tool_names }).did).toBe('Got Product Hunt and Canva ready');
    expect(toolLine('enable_tools', {}).did).toBe('Got its tools ready');
  });

  it('names the connected tool it went through', () => {
    expect(toolLine('mailchimp__send_campaign', { subject: 'Sale' })).toMatchObject({
      ask: 'use send campaign: Sale',
      via: 'Mailchimp',
    });
  });
});
