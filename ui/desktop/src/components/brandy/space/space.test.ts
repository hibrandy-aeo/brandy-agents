import { describe, expect, it } from 'vitest';
import { csvRows } from './csv';
import { ownerOf } from './library';
import { withChat } from './openChats';
import { exhibitOfArtifact, exhibitOfFile } from './stage';

describe('csvRows', () => {
  it('reads quotes, commas and line breaks inside a cell', () => {
    expect(csvRows('name,note\r\n"Tea, green","He said ""yes""\nand left"\r\n', 10)).toEqual([
      ['name', 'note'],
      ['Tea, green', 'He said "yes"\nand left'],
    ]);
  });

  it('stops after as many rows as it may show, and skips empty ones', () => {
    expect(csvRows('a\n\nb\nc\nd', 3)).toEqual([['a'], ['b']]);
  });
});

describe('withChat', () => {
  const chats = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ sessionId: `s${index}` }));
  const ids = (open: { sessionId: string }[]) => open.map(({ sessionId }) => sessionId);

  it('puts the chat in use last and keeps what it was opened with', () => {
    const open = [
      { sessionId: 'a', initialMessage: { msg: 'Hi', images: [] } },
      { sessionId: 'b' },
    ];
    expect(withChat(open, { sessionId: 'a' }, () => false)).toEqual([open[1], open[0]]);
  });

  it('sends the message to a chat that is open already', () => {
    const initialMessage = { msg: 'Write the plan', images: [] };
    expect(withChat([{ sessionId: 'a' }], { sessionId: 'a', initialMessage }, () => false)).toEqual(
      [{ sessionId: 'a', initialMessage }]
    );
  });

  it('lets go of the chat that was used longest ago', () => {
    expect(ids(withChat(chats(10), { sessionId: 'new' }, () => false))).toEqual([
      ...ids(chats(10)).slice(1),
      'new',
    ]);
  });

  it('never closes a chat that is at work', () => {
    const busy = (id: string) => id !== 's4';
    const open = ids(withChat(chats(12), { sessionId: 'new' }, busy));
    expect(open).not.toContain('s4');
    expect(open).toHaveLength(12);
  });
});

describe('exhibits', () => {
  it('shows a single file by what its name says it is', () => {
    expect(exhibitOfFile({ path: '/b/Plan.PDF', name: 'Plan.PDF' }).files).toEqual([
      { path: '/b/Plan.PDF', name: 'Plan.PDF', type: 'pdf' },
    ]);
  });

  it('keeps everything made in one go together', () => {
    const files = [
      { path: '/1.png', name: '1.png', type: 'png' },
      { path: '/2.png', name: '2.png', type: 'png' },
    ];
    expect(
      exhibitOfArtifact({
        id: 'x',
        title: 'Posts',
        kind: 'images',
        folder: '/',
        preview: '',
        files,
        session: null,
        madeAt: 0,
      })
    ).toEqual({ id: 'x', title: 'Posts', files });
  });
});

describe('whose file it is', () => {
  const tea = { id: 'tea', name: 'Tea', dir: 'C:\\Work\\Tea' };
  const bikes = { id: 'bikes', name: 'Bikes', dir: 'C:\\Work\\Tea\\Bikes' };
  const both = [tea, bikes];

  it('counts files right in the folder of the brand', () => {
    expect(ownerOf('c:/work/tea/Plan.pdf', both)).toBe('tea');
  });

  it('gives the inner folder to the inner brand', () => {
    expect(ownerOf('C:\\Work\\Tea\\Bikes\\a.png', both)).toBe('bikes');
  });

  it('knows no owner for what is in no folder of a brand', () => {
    expect(ownerOf('D:\\Other\\a.png', both)).toBeUndefined();
  });
});
