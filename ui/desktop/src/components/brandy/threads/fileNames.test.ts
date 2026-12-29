import { expect, it } from 'vitest';
import { onlyFileNames } from './fileNames';

it.each([
  ['D:\\my work\\2026\\chart.png I want one like it', 'chart.png I want one like it'],
  ['Read "C:\\a\\b.pdf" and /home/ali/plan.docx', 'Read "b.pdf" and plan.docx'],
  ['C:\\chart.png', 'chart.png'],
  [
    'Posts and/or emails, 1/2 page, https://moss.com/a/b',
    'Posts and/or emails, 1/2 page, https://moss.com/a/b',
  ],
  ['Use /compact', 'Use /compact'],
])('%s', (text, short) => expect(onlyFileNames(text)).toBe(short));
