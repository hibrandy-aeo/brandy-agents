import { describe, expect, it } from 'vitest';
import type { LibraryFile } from '../../../brandy/api';
import { linkedFile, linkedPath } from './fileLinks';

const file = (path: string): LibraryFile => ({
  path,
  name: path.split(/[\\/]/).pop()!,
  parent: '',
  brandId: '',
  changedAt: 0,
  size: 1,
});

describe('links to files', () => {
  it.each([
    ['sandbox:/mnt/data/Winter%20Week.xlsx', 'Winter Week.xlsx'],
    ['sandbox:/C:/Users/Sam/a.pdf', 'C:/Users/Sam/a.pdf'],
    ['file:///C:/Users/Sam/a.pdf', 'C:/Users/Sam/a.pdf'],
    ['file:///home/sam/a.pdf', '/home/sam/a.pdf'],
    ['C:%5CUsers%5CSam%5Ca.pdf', 'C:/Users/Sam/a.pdf'],
    ['posts/june.md', 'posts/june.md'],
    ['100%.md', '100%.md'],
  ])('%s means a file', (href, path) => expect(linkedPath(href)).toBe(path));

  it.each(['https://example.com/a.pdf', 'mailto:a@example.com', 'slack://open', '#top', ''])(
    '%s does not',
    (href) => expect(linkedPath(href)).toBeNull()
  );

  it('finds the file by its path, the end of it or its name', () => {
    const files = [
      file('C:\\Users\\Sam\\Brandy Agents\\old\\plan.md'),
      file('C:\\Users\\Sam\\Brandy Agents\\posts\\plan.md'),
      file('C:\\Users\\Sam\\Brandy Agents\\Winter Week.xlsx'),
    ];
    const found = (path: string) => linkedFile(path, files)?.path;
    expect(found('c:/users/sam/brandy agents/posts/plan.md')).toBe(files[1].path);
    expect(found('./posts/plan.md')).toBe(files[1].path);
    expect(found('plan.md')).toBe(files[0].path);
    expect(found('somewhere/else/winter week.xlsx')).toBe(files[2].path);
    expect(found('gone.md')).toBeUndefined();
    expect(found('posts/')).toBeUndefined();
  });
});
