// The lower end of the terminal, which is drawn again and again. All above it is written once.
import { widthOf } from './text.js';

const ESC = '\x1b[';

export class Screen {
  shown = 0; // Rows of the lower part.
  row = 0; // Where in them the cursor is.

  constructor(out = process.stdout) {
    this.out = out;
  }
  get width() {
    // A line that fills the last column would break on some terminals.
    return Math.max(20, (this.out.columns || 80) - 1);
  }
  get height() {
    return this.out.rows || 24;
  }

  back() {
    const up = this.row > 0 ? `${ESC}${this.row}A` : '';
    return this.shown > 0 ? `${up}\r${ESC}J` : '';
  }

  /** `above` stays for good. `below` is the new lower part, with the cursor at `at`, or hidden. */
  draw(above, below, at = null) {
    const most = this.height - 1;
    const skipped = Math.max(0, below.length - most);
    const rows = below.slice(skipped);
    let text = `${ESC}?2026h${ESC}?25l${this.back()}`;
    for (const line of above) text += `${line}\n`;
    text += rows.join('\n');
    this.shown = rows.length;
    this.row = Math.max(0, rows.length - 1);
    if (at) {
      const row = Math.max(0, at.row - skipped);
      if (this.row > row) text += `${ESC}${this.row - row}A`;
      text += `\r${at.column > 0 ? `${ESC}${at.column}C` : ''}${ESC}?25h`;
      this.row = row;
    }
    this.out.write(`${text}${ESC}?2026l`);
  }

  /** After the window changed its size, the terminal has broken the lines anew. */
  resized(lines) {
    const width = this.out.columns || 80;
    const rows = lines.slice(0, this.row + 1).reduce((sum, line) => sum + Math.max(1, Math.ceil(widthOf(line) / width)), 0);
    this.row = Math.min(Math.max(0, rows - 1), this.height - 1);
  }

  leave() {
    this.out.write(`${this.back()}${ESC}?25h`);
    this.shown = this.row = 0;
  }
}
