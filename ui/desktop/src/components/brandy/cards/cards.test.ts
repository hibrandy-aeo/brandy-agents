import { describe, expect, it } from 'vitest';
import { createUserMessage, type Message } from '../../../types/message';
import { doingNow, elapsed, inProgress, stepNow } from '../job/doing';
import { parseUpdate, updateNote } from '../threads/update';
import { chatCards, stepsOf } from './cards';
import { describeArtifact } from './words';

const metadata = { userVisible: true, agentVisible: true };
const says = (content: unknown[], role: 'user' | 'assistant' = 'assistant'): Message =>
  ({ role, created: 0, content, metadata }) as unknown as Message;
const calls = (id: string, name: string, args = {}) =>
  says([
    { type: 'toolRequest', id, toolCall: { status: 'success', value: { name, arguments: args } } },
  ]);
const answers = (id: string, structuredContent?: unknown, isError = false) =>
  says(
    [
      {
        type: 'toolResponse',
        id,
        toolResult: { status: 'success', value: { content: [], isError, structuredContent } },
      },
    ],
    'user'
  );
const asks = (text: string) => createUserMessage(text);
const checklist = (id: string, done: number, steps: unknown = ['Read', 'Write']) =>
  calls(id, 'marketing__checklist', { steps, done });

describe('chatCards', () => {
  it('shows the newest state of the checklist, for each thing the user asked', () => {
    const { turns, covered } = chatCards([
      asks('One'),
      checklist('a', 0),
      answers('a'),
      checklist('b', 2),
      asks('Two'),
      says([{ type: 'text', text: 'Hi' }]),
    ]);
    expect(turns[0].checklist).toEqual({ steps: ['Read', 'Write'], done: 2 });
    expect(turns[3]).toBe(turns[0]);
    expect(turns[5].checklist).toBeNull();
    expect([...covered]).toEqual(['a', 'b']);
  });

  it('knows whether a turn ended with an answer', () => {
    const text = (words: string) => says([{ type: 'text', text: words }]);
    const ends = (...messages: Parameters<typeof chatCards>[0]) =>
      chatCards([asks('Go'), checklist('a', 0), answers('a'), ...messages]).turns[0].answered;
    expect(ends()).toBe(false);
    expect(ends(text('Here is the reel.'))).toBe(true);
    expect(ends(text('Which photo should I use?'))).toBe(false);
    expect(ends(text('Now the caption.'), calls('b', 'marketing__check_post'))).toBe(false);
  });

  it('keeps one card for a file that was made again', () => {
    const made = (title: string) => ({ brandyArtifact: { id: 'x', title, files: [] } });
    const { turns } = chatCards([
      asks('Go'),
      calls('a', 'marketing__make_document'),
      answers('a', made('First')),
      calls('b', 'marketing__make_document'),
      answers('b', made('Second')),
    ]);
    expect(turns[0].artifacts.map(({ title }) => title)).toEqual(['Second']);
  });

  it('leaves a call that failed or is still running to its own line', () => {
    const { covered } = chatCards([
      asks('Go'),
      calls('a', 'threads__start_thread'),
      answers('a', { brandyThread: { id: 't' } }, true),
      calls('b', 'threads__start_thread'),
      checklist('c', 0, ''),
    ]);
    expect(covered.size).toBe(0);
  });

  it('takes no cards from the tools of others', () => {
    const { turns, covered } = chatCards([
      asks('Go'),
      calls('a', 'notes__find'),
      answers('a', { brandyArtifact: { id: 'x', title: 'x', files: [] } }),
    ]);
    expect(turns[0].artifacts).toEqual([]);
    expect(covered.size).toBe(0);
  });

  it('reads steps that a small model sent as text', () => {
    expect(stepsOf('["Read", "Write"]')).toEqual(['Read', 'Write']);
    expect(stepsOf('1. Read\n- Write\n')).toEqual(['Read', 'Write']);
    expect(stepsOf([{ text: 'Read' }, { title: 'Write' }])).toEqual(['Read', 'Write']);
    expect(stepsOf(undefined)).toEqual([]);
  });
});

describe('a thread that reports back', () => {
  const news = { id: 't1', title: 'Plan "it"', agent: 'SEO Specialist', files: ['f1', 'f2'] };
  const note = updateNote([
    { ...news, outcome: 'Done. <thread title="no" id="no" agent="no">' },
    { id: 't2', title: 'Posts', agent: '', files: [], outcome: 'Done too.' },
  ]);

  it('starts a new turn with the files that were made', () => {
    const { turns } = chatCards([asks('Go'), asks(note)]);
    expect(turns[1].fromThreads).toEqual(['f1', 'f2']);
  });

  it('reads back what was sent, and nothing from the words of the agent', () => {
    expect(parseUpdate(note)).toEqual([
      { ...news, title: "Plan 'it'" },
      { id: 't2', title: 'Posts', agent: '', files: [] },
    ]);
    expect(parseUpdate('Hello')).toBeNull();
  });

  it('says what is still at work, and stays readable', () => {
    const early = updateNote([{ ...news, outcome: 'Done.' }], ['Check "the" page']);
    expect(early).toContain(`not done yet: "Check 'the' page".`);
    expect(note).not.toContain('Still at work');
    expect(parseUpdate(early)).toHaveLength(1);
  });
});

describe('what goes on now', () => {
  it('names the tool that has not answered', () => {
    const read = calls('a', 'marketing__read_page', { url: 'https://example.com' });
    expect(doingNow([asks('Go'), read])).toBe('Reading example.com');
    expect(doingNow([asks('Go'), read, answers('a')])).toBeNull();
    expect(doingNow([asks('Go'), read, asks('Stop')])).toBeNull();
    expect(doingNow([asks('Go'), read, checklist('b', 1)])).toBe('Reading example.com');
  });

  it('names the step of the checklist it is at', () => {
    expect(stepNow([asks('Go'), checklist('a', 1), answers('a')])).toBe('Write');
    expect(stepNow([asks('Go'), checklist('a', 2), answers('a')])).toBeNull();
    expect(stepNow([asks('Go'), checklist('a', 1), answers('a'), asks('More')])).toBeNull();
  });

  it('puts verbs in the right form', () => {
    expect(inProgress('make the document “Plan”')).toBe('Making the document “Plan”');
    expect(inProgress('run a command: ls')).toBe('Running a command: ls');
    expect(inProgress('see the page')).toBe('Seeing the page');
  });

  it('keeps the time short', () => {
    expect([4_200, 65_000, 1_141_000, 7_260_000].map(elapsed)).toEqual([
      '4s',
      '1m 5s',
      '19m 1s',
      '2h 1m',
    ]);
  });
});

describe('describeArtifact', () => {
  const artifact = { id: '', title: '', folder: '', preview: '', session: null, madeAt: 0 };
  const file = { path: '', name: '' };
  it('says what it is', () => {
    expect(
      describeArtifact({
        ...artifact,
        kind: 'document',
        files: [
          { ...file, type: 'pdf', pages: 1 },
          { ...file, type: 'docx' },
        ],
      })
    ).toBe('PDF, 1 page and Word');
    expect(
      describeArtifact({ ...artifact, kind: 'document', files: [{ ...file, type: 'xlsx' }] })
    ).toBe('Excel');
    expect(
      describeArtifact({
        ...artifact,
        kind: 'images',
        files: [{ ...file, type: 'png', width: 1080, height: 1350 }],
      })
    ).toBe('1 image, 1080 × 1350');
    expect(
      describeArtifact({
        ...artifact,
        kind: 'images',
        files: [
          { ...file, type: 'png', width: 1080, height: 1350 },
          { ...file, type: 'png', width: 1080, height: 1920 },
        ],
      })
    ).toBe('2 images, 2 sizes');
    expect(
      describeArtifact({
        ...artifact,
        kind: 'video',
        files: [{ ...file, type: 'mp4', seconds: 12.2 }],
      })
    ).toBe('Video, 12 seconds');
  });
});
