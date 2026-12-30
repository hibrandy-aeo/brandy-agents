import type { KeyboardEvent } from 'react';
import { expect, it, vi } from 'vitest';
import { itemForKey, type MenuItem } from '../menu';

const press = (key: string, held: Partial<KeyboardEvent> = {}) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, ...held }) as KeyboardEvent;

const items: MenuItem[] = [
  { icon: 'edit', label: 'Rename', shortcut: 'R', onSelect: vi.fn() },
  { icon: 'check', label: 'Resolve', shortcut: 'A', disabled: true, onSelect: vi.fn() },
];

it('finds what a key does, and leaves Ctrl and disabled ones alone', () => {
  expect(itemForKey(items, press('r'))?.label).toBe('Rename');
  expect(itemForKey(items, press('r', { ctrlKey: true }))).toBeUndefined();
  expect(itemForKey(items, press('a'))).toBeUndefined();
});
