import type { KeyboardShortcuts } from '../../../utils/settings';

export type ShortcutId = keyof KeyboardShortcuts;

export const SHORTCUTS: {
  title: string;
  items: { id: ShortcutId; name: string; help?: string }[];
}[] = [
  {
    title: 'From any app',
    items: [
      { id: 'focusWindow', name: 'Open Brandy Agents' },
      { id: 'quickLauncher', name: 'Quick question', help: 'A small box over whatever you do.' },
    ],
  },
  {
    title: 'In Brandy Agents',
    items: [
      { id: 'newChat', name: 'New chat' },
      { id: 'newChatWindow', name: 'New window' },
      { id: 'openDirectory', name: 'Open a folder' },
      { id: 'settings', name: 'Settings' },
      { id: 'toggleNavigation', name: 'Show or hide the sidebar' },
      { id: 'alwaysOnTop', name: 'Keep the window on top' },
    ],
  },
  {
    title: 'Find in a chat',
    items: [
      { id: 'find', name: 'Find' },
      { id: 'findNext', name: 'Next match' },
      { id: 'findPrevious', name: 'Previous match' },
    ],
  },
];

/** These two are watched outside the window, so a change works at once. */
export const WORKS_AT_ONCE: ShortcutId[] = ['focusWindow', 'quickLauncher', 'toggleNavigation'];

export const shortcutName = (id: string): string =>
  SHORTCUTS.flatMap((group) => group.items).find((item) => item.id === id)?.name ?? id;

const NAMED: Record<string, string> = {
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Enter: 'Return',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

interface Pressed {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** The keys in Electron's own spelling, or null while only Ctrl, Alt or Shift are down. */
export function acceleratorOf(event: Pressed): string | null {
  if (['Control', 'Meta', 'Alt', 'Shift'].includes(event.key)) return null;
  const { code } = event;
  const key = code.startsWith('Key')
    ? code.slice(3)
    : code.startsWith('Digit')
      ? code.slice(5)
      : (NAMED[code] ?? NAMED[event.key] ?? event.key);
  const parts = [
    (event.ctrlKey || event.metaKey) && 'CommandOrControl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    key.length === 1 ? key.toUpperCase() : key,
  ];
  return parts.filter(Boolean).join('+');
}

export const shortcutKeys = (accelerator: string, mac: boolean): string[] =>
  accelerator
    .replace('CommandOrControl', mac ? '⌘' : 'Ctrl')
    .replace('Alt', mac ? '⌥' : 'Alt')
    .replace('Shift', mac ? '⇧' : 'Shift')
    .split('+');
