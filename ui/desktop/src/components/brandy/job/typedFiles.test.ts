import { expect, it } from 'vitest';
import { typedFiles } from './attachments';

it.each([
  [
    'Make it like C:\\Users\\Ada\\my pictures\\ref.png, please',
    ['C:\\Users\\Ada\\my pictures\\ref.png'],
  ],
  ['Compare "/home/ada/a.pdf" and /home/ada/b.xlsx.', ['/home/ada/a.pdf', '/home/ada/b.xlsx']],
  ['See https://example.com/a.png and plan.md', []],
  ['Read C:\\Users\\Ada\\.ssh\\id_rsa', []],
  [`${'word '.repeat(400)} C:\\a.png`, []],
])('%s', (text, files) => expect(typedFiles(text)).toEqual(files));
