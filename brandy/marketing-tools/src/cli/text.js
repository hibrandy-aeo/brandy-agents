// Text for the terminal: colors, simple Markdown, and lines that break between words.
const ESC = '\x1b';
// eslint-disable-next-line no-control-regex
const CODES = /\x1b\[[0-9;]*m|\x1b\]8;;[^\x07]*\x07/g;

const plainColors = 'NO_COLOR' in process.env;
const paint = (on, off) => (text) => (plainColors || !text ? text : `${ESC}[${on}m${text}${ESC}[${off}m`);
export const bold = paint('1', '22');
export const dim = paint('2', '22');
export const italic = paint('3', '23');
export const purple = paint('38;5;141', '39');
export const orange = paint('38;5;215', '39');

/** What an agent, a file or a website wrote must not steer the terminal. */
export const clean = (text) =>
  // eslint-disable-next-line no-control-regex
  String(text ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '');
export const oneLine = (text) => clean(text).replace(/\s+/g, ' ').trim();

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}|\ufe0f/u;
const NONE = /^[\p{Mark}\u200b-\u200f]+$/u;
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const split = (text) => Array.from(letters.segment(text), ({ segment }) => segment);
export const widthOfOne = (letter) => (NONE.test(letter) ? 0 : WIDE.test(letter) ? 2 : 1);
export const widthOf = (text) => {
  const bare = text.replace(CODES, '');
  // eslint-disable-next-line no-control-regex
  if (/^[\x20-\x7e]*$/.test(bare)) return bare.length;
  return split(bare).reduce((sum, letter) => sum + widthOfOne(letter), 0);
};

export function cut(text, width) {
  if (widthOf(text) <= width) return text;
  let out = '';
  let used = 1;
  for (const letter of split(text)) {
    used += widthOfOne(letter);
    if (used > width) break;
    out += letter;
  }
  return `${out}…`;
}

/** Breaks a line between words. Later lines start with `indent`. */
export function wrap(text, width, indent = '') {
  if (widthOf(text) <= width) return [text];
  const lines = [];
  let line = '';
  let used = 0;
  const next = () => {
    lines.push(line.trimEnd());
    line = indent;
    used = widthOf(indent);
  };
  for (const word of text.split(/(?<= )/)) {
    const size = widthOf(word.trimEnd());
    if (used + size > width && used > widthOf(indent)) next();
    if (size <= width - widthOf(indent)) {
      line += word;
      used += widthOf(word);
      continue;
    }
    // Longer than a whole line, such as an address.
    let rest = word;
    while (rest) {
      const code = /^(?:\x1b\[[0-9;]*m)+/.exec(rest)?.[0]; // eslint-disable-line no-control-regex
      const part = code ?? split(rest.slice(0, 64))[0];
      const wide = code ? 0 : widthOfOne(part);
      if (used + wide > width) next();
      line += part;
      used += wide;
      rest = rest.slice(part.length);
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

function inline(text) {
  return text
    .split(/(`[^`]+`)/)
    .map((part) =>
      /^`[^`]+`$/.test(part)
        ? purple(part.slice(1, -1))
        : part
            .replace(/!?\[([^\]]+)\]\(<?([^)>]+)>?\)/g, (_all, label, to) => (label === to ? to : `${label} ${dim(`(${to})`)}`))
            .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_all, one, two) => bold(one ?? two))
            .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=$|[\s).,;:!?])/g, (_all, before, words) => before + italic(words))
    )
    .join('');
}

/** Turns Markdown into lines, one source line at a time, so that an answer can show while it comes. */
export class Markdown {
  code = false;
  constructor(width) {
    this.width = Math.max(20, width);
  }
  line(source) {
    const { width } = this;
    if (/^\s*(```|~~~)/.test(source)) {
      this.code = !this.code;
      return [];
    }
    if (this.code) return wrap(source, width - 2).map((line) => `  ${purple(line)}`);
    if (!source.trim()) return [''];
    const heading = /^\s{0,3}#{1,6}\s+(.*?)\s*#*$/.exec(source);
    if (heading) return wrap(bold(inline(heading[1].replace(/\*\*/g, ''))), width);
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(source)) return [dim('─'.repeat(Math.min(40, width)))];
    const quote = /^\s*>\s?(.*)$/.exec(source);
    if (quote) return wrap(inline(quote[1]), width - 2).map((line) => `${dim('│')} ${line}`);
    const item = /^(\s*)(?:[-*+]|(\d+[.)]))\s+(.*)$/.exec(source);
    if (item) {
      const [, space, number, words] = item;
      const mark = `${space}${number ?? '•'} `;
      return wrap(mark + inline(words.replace(/^\[ \]/, '☐').replace(/^\[[xX]\]/, '☑')), width, ' '.repeat(mark.length));
    }
    if (/^\s*\|.*\|\s*$/.test(source)) return this.row(source);
    return wrap(inline(source), width);
  }
  row(source) {
    const cells = source.trim().slice(1, -1).split('|').map((cell) => cell.trim());
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) return [];
    return wrap(cells.map(inline).join(dim('  |  ')), this.width, '    ');
  }
}
