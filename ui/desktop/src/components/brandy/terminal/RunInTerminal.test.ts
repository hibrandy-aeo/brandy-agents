import { expect, it } from 'vitest';
import { oneCommand } from './RunInTerminal';

it('takes one command of a shell, without its prompt', () => {
  expect(oneCommand('$ npm install\n', 'bash')).toBe('npm install');
  expect(oneCommand('Get-ChildItem', 'powershell')).toBe('Get-ChildItem');
});

it('leaves out what a shell would run before the user pressed Enter', () => {
  expect(oneCommand('cd site\nnpm install', 'bash')).toBeNull();
  expect(oneCommand('echo a\recho b', 'bash')).toBeNull();
  expect(oneCommand('print(1)', 'python')).toBeNull();
});
