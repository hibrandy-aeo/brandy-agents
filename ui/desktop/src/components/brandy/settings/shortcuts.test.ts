import { describe, expect, it } from 'vitest';
import { acceleratorOf, shortcutKeys } from './shortcuts';

const press = (key: string, code: string, rest = {}) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...rest,
});

describe('shortcuts', () => {
  it('waits for a real key and spells it the way Electron does', () => {
    expect(acceleratorOf(press('Control', 'ControlLeft', { ctrlKey: true }))).toBeNull();
    expect(acceleratorOf(press('Ø', 'KeyO', { altKey: true, shiftKey: true }))).toBe('Alt+Shift+O');
    expect(acceleratorOf(press(' ', 'Space', { ctrlKey: true }))).toBe('CommandOrControl+Space');
    expect(acceleratorOf(press('!', 'Digit1', { metaKey: true }))).toBe('CommandOrControl+1');
  });

  it('shows the keys of the computer it runs on', () => {
    expect(shortcutKeys('CommandOrControl+Shift+T', false)).toEqual(['Ctrl', 'Shift', 'T']);
    expect(shortcutKeys('CommandOrControl+Alt+N', true)).toEqual(['⌘', '⌥', 'N']);
  });
});
