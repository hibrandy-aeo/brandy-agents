import { expect, it } from 'vitest';
import { workOf } from './work';

it('knows a command', () => {
  expect(workOf({ command: 'npm test', cwd: '/site' })).toEqual({
    kind: 'command',
    command: 'npm test',
    folder: '/site',
  });
});

it('knows a written file by the names that different models use', () => {
  const written = { kind: 'written', path: 'a.py', code: 'print(1)' };
  expect(workOf({ path: 'a.py', content: 'print(1)' })).toEqual(written);
  expect(workOf({ file_path: 'a.py', content: 'print(1)' })).toEqual(written);
  expect(workOf({ command: 'create', path: 'a.py', file_text: 'print(1)' })).toEqual(written);
});

it('shows only the lines that changed as changed', () => {
  expect(
    workOf({ path: 'a.py', before: 'a = 1\nb = 2\nc = 3', after: 'a = 1\nb = 4\nb2 = 5\nc = 3' })
  ).toEqual({ kind: 'changed', path: 'a.py', diff: ' a = 1\n-b = 2\n+b = 4\n+b2 = 5\n c = 3' });
  expect(workOf({ path: 'a', old_string: 'x\n', new_string: '' })).toMatchObject({
    diff: '-x\n-',
  });
  expect(workOf({ path: 'a', old_str: 'x\nx', new_str: 'x' })).toMatchObject({ diff: ' x\n-x' });
});

it('leaves everything else as it is', () => {
  expect(workOf({ path: 'a.pdf' })).toBeUndefined();
  expect(workOf({ command: 'view', path: 'a.py' })).toBeUndefined();
  expect(workOf({ query: 'bread' })).toBeUndefined();
});
