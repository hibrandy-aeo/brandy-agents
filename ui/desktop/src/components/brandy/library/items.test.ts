import { describe, expect, it } from 'vitest';
import type { Artifact, LibraryFile } from '../../../brandy/api';
import { madeFrom } from '../space/made';
import type { ThreadItem } from '../threads/useThreads';
import { inLibrary } from './items';

const places = [
  { id: 'tea', dir: 'C:\\Work\\Tea' },
  { id: 'spring', dir: 'C:\\Work\\Tea\\Projects\\Spring' },
];
const file = (path: string, brandId: string, changedAt: number): LibraryFile => ({
  path,
  name: path.split('\\').pop()!,
  parent: '',
  brandId,
  changedAt,
  size: 1,
});
const post: Artifact = {
  id: 'post',
  title: 'Spring post',
  kind: 'images',
  folder: '',
  preview: '',
  files: [{ path: 'C:\\Work\\Tea\\Projects\\Spring\\post.png', name: 'post.png', type: 'png' }],
  session: 's1',
  madeAt: 5,
};
const thread: ThreadItem = {
  id: 's1',
  title: 'Write the plan',
  agent: '',
  line: '',
  at: 3,
  group: 'idle',
  unread: false,
  placeId: 'tea',
};
const made = madeFrom(
  [post],
  [
    file('C:\\Work\\Tea\\plan.pdf', 'tea', 9),
    file('C:\\Work\\Tea\\Projects\\Spring\\post.png', 'spring', 5),
    file('C:\\Work\\Tea\\setup.exe', 'tea', 10),
  ],
  places
);
const everything = { words: '', found: new Set<string>(), kind: null, placeId: null } as const;
const ids = (wanted: Partial<Parameters<typeof inLibrary>[0]>) =>
  inLibrary({ made, threads: [thread], ...everything, ...wanted }).map(({ title }) => title);

describe('what the library holds', () => {
  it('names a file once when an agent made it, and leaves out what it cannot show', () => {
    expect(made.map(({ exhibit, kind, placeId }) => [exhibit.title, kind, placeId])).toEqual([
      ['plan.pdf', 'document', 'tea'],
      ['Spring post', 'image', 'spring'],
    ]);
  });

  it('puts files and chats in one row by time', () => {
    expect(ids({})).toEqual(['plan.pdf', 'Spring post', 'Write the plan']);
  });

  it('finds words in titles and what the engine found inside a chat', () => {
    expect(ids({ words: 'PLAN' })).toEqual(['plan.pdf', 'Write the plan']);
    expect(ids({ words: 'lighthouse', found: new Set(['s1']) })).toEqual(['Write the plan']);
  });

  it('keeps to one type or one place', () => {
    expect(ids({ kind: 'image', threads: [] })).toEqual(['Spring post']);
    expect(ids({ placeId: 'tea' })).toEqual(['plan.pdf', 'Write the plan']);
  });
});
