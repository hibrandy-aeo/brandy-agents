import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal as Xterm, type ITheme } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { TerminalPart } from '../../../brandy/api';
import { appearance } from '../appearance';

const api = window.electron.brandy.terminals;
const LINES_BACK = 5000;
const SAY_AFTER = 50_000;

/** Readable on our paper and in the dark, where the usual sixteen colors are not. */
const LIGHT = {
  black: '#1c1c1c',
  red: '#b3261e',
  green: '#1f7a45',
  yellow: '#8a5a00',
  blue: '#2f5bd0',
  magenta: '#7a3fd6',
  cyan: '#0e7490',
  white: '#5c5c5c',
  brightBlack: '#6b6b6b',
  brightRed: '#c43a31',
  brightGreen: '#26803f',
  brightYellow: '#946200',
  brightBlue: '#3b67dc',
  brightMagenta: '#8a4fe6',
  brightCyan: '#0f7f9c',
  brightWhite: '#1c1c1c',
};
const DARK = {
  black: '#3a3a3a',
  red: '#ff8a80',
  green: '#7ddc9b',
  yellow: '#f2c66d',
  blue: '#8fb0ff',
  magenta: '#c0a6ff',
  cyan: '#7fd8e8',
  white: '#d6d6d6',
  brightBlack: '#949494',
  brightRed: '#ffa49c',
  brightGreen: '#9be8b3',
  brightYellow: '#f7d692',
  brightBlue: '#adc5ff',
  brightMagenta: '#d3c1ff',
  brightCyan: '#a3e5f0',
  brightWhite: '#ffffff',
};

function look(): { theme: ITheme; fontFamily: string; fontSize: number } {
  const style = window.getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const dark = document.documentElement.classList.contains('dark');
  return {
    theme: {
      ...(dark ? DARK : LIGHT),
      background: color('--b-win'),
      foreground: color('--b-ink'),
      cursor: color('--b-ink'),
      cursorAccent: color('--b-win'),
      selectionBackground: dark ? '#7157ff80' : '#7157ff40',
    },
    fontFamily: color('--font-mono'),
    fontSize: appearance.get().codeSize,
  };
}

interface Screen {
  xterm: Xterm;
  /** Moves into the page while its tab is open. */
  room: HTMLDivElement;
  fit: () => void;
}

const screens = new Map<string, Screen>();

const parts = new Map<string, (part: TerminalPart) => void>();
api.onPart((part) => parts.get(part.id)?.(part));
api.onChange((open) => {
  for (const [id, { xterm }] of screens) {
    if (open.some((terminal) => terminal.id === id)) continue;
    xterm.dispose();
    screens.delete(id);
    parts.delete(id);
  }
});

function restyle(): void {
  for (const { xterm, fit } of screens.values()) {
    Object.assign(xterm.options, look());
    fit();
  }
}
new MutationObserver(() => requestAnimationFrame(restyle)).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['class', 'style', 'data-contrast'],
});

/** Shows what came before, and then every part as it comes. */
async function follow(id: string, xterm: Xterm): Promise<void> {
  let early: TerminalPart[] | null = [];
  let said = 0;
  const draw = ({ data, upTo }: TerminalPart) =>
    xterm.write(data, () => {
      if (upTo - said < SAY_AFTER) return;
      said = upTo;
      void api.drew(id, upTo);
    });
  parts.set(id, (part) => (early ? early.push(part) : draw(part)));
  const before = await api.look(id);
  said = before.upTo;
  xterm.write(before.data, () => {
    // Questions in the old text, such as for the kind of terminal, were answered back then.
    xterm.onData((data) => void api.write(id, data));
  });
  early.filter(({ upTo }) => upTo > before.upTo).forEach(draw);
  early = null;
}

function create(id: string): Screen {
  const room = document.createElement('div');
  room.className = 'b-term-room';
  const xterm = new Xterm({
    ...look(),
    scrollback: LINES_BACK,
    lineHeight: 1.25,
    cursorBlink: false,
    minimumContrastRatio: 4.5,
    screenReaderMode: true,
    ...(window.electron.platform === 'win32' && { windowsPty: { backend: 'conpty' } }),
  });
  const fitting = new FitAddon();
  xterm.loadAddon(fitting);
  xterm.loadAddon(
    new WebLinksAddon((_event, address) => void window.electron.openExternal(address))
  );
  xterm.onResize(({ cols, rows }) => void api.resize(id, cols, rows));
  xterm.attachCustomKeyEventHandler((event) => {
    if (event.type !== 'keydown' || event.altKey || !(event.ctrlKey || event.metaKey)) return true;
    const key = event.key.toLowerCase();
    if (key === '`') return false;
    if (key === 'v') return false;
    if (key === 'c' && xterm.hasSelection()) {
      void navigator.clipboard.writeText(xterm.getSelection());
      xterm.clearSelection();
      event.preventDefault();
      return false;
    }
    return true;
  });
  // The keys of the shell, such as Ctrl K, are not those of the app while the user types here.
  room.addEventListener('keydown', (event) => {
    if (event.key !== '`') event.stopPropagation();
  });
  return {
    xterm,
    room,
    fit: () => {
      if (room.clientWidth && room.clientHeight) fitting.fit();
    },
  };
}

export function screenOf(id: string): Screen {
  let screen = screens.get(id);
  if (!screen) {
    screen = create(id);
    screens.set(id, screen);
  }
  return screen;
}

/** For a room that is in the page, because the letters are measured there. */
export function showIn(id: string, place: HTMLElement): () => void {
  const isNew = !screens.has(id);
  const { xterm, room, fit } = screenOf(id);
  place.append(room);
  if (isNew) {
    xterm.open(room);
    void follow(id, xterm);
  }
  fit();
  xterm.focus();
  const observer = new ResizeObserver(fit);
  observer.observe(room);
  return () => {
    observer.disconnect();
    room.remove();
  };
}

const LINES_TO_ASK = 60;

/** What the user selected, or the last lines. */
export function textOf(id: string): string {
  const { xterm } = screenOf(id);
  const selected = xterm.getSelection();
  if (selected.trim()) return selected.trim();
  const { active } = xterm.buffer;
  const lines: string[] = [];
  for (let at = 0; at < active.length; at++) {
    const line = active.getLine(at);
    const text = line?.translateToString(true) ?? '';
    if (line?.isWrapped) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return lines.join('\n').trimEnd().split('\n').slice(-LINES_TO_ASK).join('\n').trim();
}
