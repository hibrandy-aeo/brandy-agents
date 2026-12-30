// Writes a chat down in the terminal. What can no longer change is written once and stays.
import { bold, clean, dim, Markdown, oneLine, orange, purple, wrap } from './text.js';

const MARKS = { done: '✓', failed: '✗' };

export class ChatLog {
  items = [];
  /** How many items are written for good, and how many lines of the next one, if it is an answer. */
  written = 0;
  lines = 0;
  markdown = null;

  constructor(width) {
    this.width = width;
  }

  take({ from, items }) {
    this.items = [...this.items.slice(0, from), ...items];
    if (this.written > this.items.length) this.skipTo(this.items.length);
  }
  /** Leaves out what was said long ago. */
  skipTo(at) {
    this.written = Math.max(0, at);
    this.lines = 0;
    this.markdown = null;
  }

  /** The lines that are ready. With `all`, nothing more will come. */
  ready(all) {
    const out = [];
    while (this.written < this.items.length) {
      const item = this.items[this.written];
      const last = this.written === this.items.length - 1;
      if (item.kind === 'text') {
        const source = clean(item.text).split('\n');
        const over = !last || all;
        if (this.lines === 0) this.markdown = new Markdown(this.width - 2);
        for (; this.lines < source.length - (over ? 0 : 1); this.lines++) {
          const mark = this.lines === 0 ? `${purple('●')} ` : '  ';
          if (this.lines === 0) out.push('');
          this.markdown.line(source[this.lines]).forEach((line, at) => out.push((at === 0 ? mark : '  ') + line));
        }
        if (!over) break;
      } else {
        if (item.kind === 'step' && item.state === 'doing' && !all) break;
        out.push(...this.draw(item));
      }
      this.written++;
      this.lines = 0;
    }
    return out;
  }

  /** The start of the line that is still being written. */
  unfinished() {
    const item = this.items[this.written];
    if (item?.kind !== 'text' || this.written !== this.items.length - 1) return [];
    const line = clean(item.text).split('\n')[this.lines];
    if (!line?.trim() || /^\s*(```|~~~)/.test(line)) return [];
    const markdown = Object.assign(new Markdown(this.width - 2), { code: this.markdown?.code ?? false });
    const mark = this.lines === 0 ? `${purple('●')} ` : '  ';
    const lines = markdown.line(line).map((part, at) => (at === 0 ? mark : '  ') + part);
    return this.lines === 0 ? ['', ...lines] : lines;
  }

  draw(item) {
    const { width } = this;
    if (item.kind === 'user') {
      const lines = clean(item.text).split('\n').flatMap((line) => wrap(line, width - 2));
      return ['', ...lines.map((line, at) => `${at === 0 ? purple('›') : ' '} ${bold(line)}`)];
    }
    if (item.kind === 'step') {
      const mark = item.state === 'failed' ? orange(MARKS.failed) : purple(MARKS.done);
      return wrap(`  ${mark} ${dim(oneLine(item.state === 'failed' ? `Did not work: ${item.ask}` : item.did))}`, width, '    ');
    }
    if (item.kind === 'file') {
      return ['', ...wrap(`  ${purple('▪')} ${bold(oneLine(item.title))}`, width), ...wrap(`    ${dim(oneLine(item.path))}`, width, '    ')];
    }
    return wrap(`  ${orange('!')} ${oneLine(item.text)}`, width, '    ');
  }
}

export function checklistLines({ steps, done }, width) {
  return steps.flatMap((step, at) => {
    const mark = at < done ? purple('✓') : at === done ? purple('›') : dim('○');
    return wrap(`  ${mark} ${at === done ? oneLine(step) : dim(oneLine(step))}`, width, '    ');
  });
}
