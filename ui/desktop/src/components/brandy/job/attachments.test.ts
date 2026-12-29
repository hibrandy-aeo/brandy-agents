import { describe, expect, it } from 'vitest';
import { asFolder, isFolder, splitFiles, withFiles } from './attachments';

const PATHS = ['C:\\My clients\\Fernleaf brief.pdf', '/home/me/prices.csv'];

describe('files that go with a message', () => {
  it.each(['Use the prices in this list', '', 'Two\n\nparagraphs'])(
    'come back from "%s"',
    (text) => {
      expect(splitFiles(withFiles(text, PATHS))).toEqual({ text, paths: PATHS });
    }
  );

  it('leaves a message without files alone', () => {
    expect(withFiles('Hello', [])).toBe('Hello');
    for (const text of ['Hello', 'Files to use:', 'Files to use:\nnone']) {
      expect(splitFiles(text)).toEqual({ text, paths: [] });
    }
  });

  it('marks folders in the way of the computer they are on', () => {
    expect(asFolder('D:\\Shop\\Photos')).toBe('D:\\Shop\\Photos\\');
    expect(asFolder('/home/me/photos')).toBe('/home/me/photos/');
    expect(asFolder('D:\\')).toBe('D:\\');
    expect(isFolder('D:\\Shop\\list.csv')).toBe(false);
  });
});
