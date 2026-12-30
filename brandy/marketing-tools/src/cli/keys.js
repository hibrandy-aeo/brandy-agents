// Reads single keys and pasted text from the terminal.
const NAMES = {
  '\r': 'enter',
  '\n': 'newline',
  '\t': 'tab',
  '\x7f': 'backspace',
  '\b': 'backspace',
  '\x01': 'home',
  '\x02': 'left',
  '\x03': 'ctrl-c',
  '\x04': 'ctrl-d',
  '\x05': 'end',
  '\x06': 'right',
  '\x0b': 'cut-end',
  '\x0c': 'redraw',
  '\x0e': 'down',
  '\x10': 'up',
  '\x15': 'cut-start',
  '\x17': 'cut-word',
  '\x1b': 'escape',
  '\x1b\r': 'newline',
  '\x1b\n': 'newline',
  '\x1b[13;2u': 'newline',
  '\x1b[27;2;13~': 'newline',
  '\x1b\x7f': 'cut-word',
  '\x1bb': 'word-left',
  '\x1bf': 'word-right',
  '\x1b[Z': 'shift-tab',
};
const ENDS = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' };
const TILDES = { 1: 'home', 3: 'delete', 4: 'end', 7: 'home', 8: 'end' };
const START = '\x1b[200~';
const STOP = '\x1b[201~';
/** An escape sequence can arrive in two pieces, and the key Esc is the start of all of them. */
const ESCAPE_MS = 40;

function nameOf(code) {
  if (NAMES[code]) return NAMES[code];
  // eslint-disable-next-line no-control-regex
  const [, numbers = '', end] = /^\x1b[[O]([\d;]*)([A-Za-z~])$/.exec(code) ?? [];
  if (!end) return '';
  if (end === '~') return TILDES[numbers.split(';')[0]] ?? '';
  const name = ENDS[end] ?? '';
  return /;[35]$/.test(numbers) && /^(left|right)$/.test(name) ? `word-${name}` : name;
}

// eslint-disable-next-line no-control-regex
const ONE = /^(?:\x1b[[O][\d;]*[A-Za-z~]|\x1b[^[O]|[\x00-\x1f\x7f])/;
// eslint-disable-next-line no-control-regex
const UNFINISHED = /^\x1b(?:[[O][\d;]*)?$/;

/** Calls `onKey(name)` for keys and `onText(text)` for letters and pasted text. */
export function readKeys(onKey, onText) {
  let held = '';
  let timer = null;
  const read = (last = false) => {
    while (held) {
      if (held.startsWith(START)) {
        const end = held.indexOf(STOP);
        if (end === -1) return;
        onText(held.slice(START.length, end).replace(/\r\n?/g, '\n'), true);
        held = held.slice(end + STOP.length);
        continue;
      }
      if (UNFINISHED.test(held) && !last) {
        timer = setTimeout(() => read(true), ESCAPE_MS);
        return;
      }
      const code = UNFINISHED.test(held) ? held : ONE.exec(held)?.[0];
      if (code) {
        const name = nameOf(code);
        // Esc and then a letter, typed so fast that they came together.
        const both = !name && /^.[^[O]$/su.test(code) && code[0] === '\x1b';
        held = held.slice(both ? 1 : code.length);
        if (both) onKey('escape');
        if (name) onKey(name);
        continue;
      }
      // eslint-disable-next-line no-control-regex
      const text = /^[^\x00-\x1f\x7f]+/.exec(held)[0];
      held = held.slice(text.length);
      onText(text, false);
    }
  };
  return (chunk) => {
    clearTimeout(timer);
    // Terminals without marks for pasted text send it as one piece with line ends in it.
    const bare = String(chunk);
    // eslint-disable-next-line no-control-regex
    if (!held && bare.length > 8 && /[\r\n](?=.)/s.test(bare) && !bare.includes('\x1b')) return onText(bare.replace(/\r\n?/g, '\n'), true);
    held += bare;
    read();
  };
}

/** The box that people write in. */
export class Editor {
  letters = [];
  at = 0;
  history = [];
  past = -1;
  constructor(split) {
    this.split = split;
  }
  get text() {
    return this.letters.join('');
  }
  set(text) {
    this.letters = this.split(text);
    this.at = this.letters.length;
  }
  insert(text) {
    const more = this.split(text);
    this.letters.splice(this.at, 0, ...more);
    this.at += more.length;
  }
  take() {
    const { text } = this;
    if (text.trim() && this.history.at(-1) !== text) this.history.push(text);
    this.past = -1;
    this.set('');
    return text;
  }
  word(step) {
    let { at } = this;
    const next = () => this.letters[step < 0 ? at - 1 : at];
    while (next() !== undefined && /\s/.test(next())) at += step;
    while (next() !== undefined && !/\s/.test(next())) at += step;
    return at;
  }
  remove(from, to) {
    this.letters.splice(from, to - from);
    this.at = from;
  }
  recall(step) {
    const past = this.past === -1 ? this.history.length : this.past;
    const next = Math.max(0, Math.min(this.history.length, past + step));
    if (next === past) return;
    if (this.past === -1) this.draft = this.text;
    this.past = next === this.history.length ? -1 : next;
    this.set(this.past === -1 ? this.draft : this.history[next]);
  }
  /** Up and down move between lines first. */
  vertical(step) {
    const lines = this.text.split('\n').map((line) => this.split(line).length);
    let row = 0;
    let column = this.at;
    while (column > lines[row]) column -= lines[row++] + 1;
    const next = row + step;
    if (next < 0 || next >= lines.length) return this.recall(step);
    this.at = lines.slice(0, next).reduce((sum, size) => sum + size + 1, 0) + Math.min(column, lines[next]);
  }
  key(name) {
    const moves = {
      left: () => (this.at = Math.max(0, this.at - 1)),
      right: () => (this.at = Math.min(this.letters.length, this.at + 1)),
      home: () => (this.at = this.letters.slice(0, this.at).lastIndexOf('\n') + 1),
      end: () => {
        const next = this.letters.indexOf('\n', this.at);
        this.at = next === -1 ? this.letters.length : next;
      },
      'word-left': () => (this.at = this.word(-1)),
      'word-right': () => (this.at = this.word(1)),
      up: () => this.vertical(-1),
      down: () => this.vertical(1),
      backspace: () => this.at > 0 && this.remove(this.at - 1, this.at),
      delete: () => this.at < this.letters.length && this.remove(this.at, this.at + 1),
      'cut-word': () => this.remove(this.word(-1), this.at),
      'cut-start': () => this.remove(0, this.at),
      'cut-end': () => this.remove(this.at, this.letters.length),
      newline: () => this.insert('\n'),
    };
    if (!moves[name]) return false;
    moves[name]();
    return true;
  }
}
