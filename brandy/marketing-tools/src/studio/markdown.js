// One reading of the text a model wrote, shared by the PDF and the Word file.
import { marked } from '../../vendor/marked/marked.esm.js';

const CHART_LINE = /^[-*]?\s*(.{1,80}?)\s*[:|]\s*([$€£]?\s?\d[\d.,]*\s*(?:%|[a-z]{1,8})?)\s*$/i;

/** Chart rows out of a ```chart block, or nothing when its lines are not "name: number". */
export function chartRows(text) {
  const rows = text.split('\n').filter((line) => line.trim()).map((line) => CHART_LINE.exec(line));
  if (rows.length < 2 || rows.some((row) => !row)) return null;
  return rows.map(([, name, value]) => ({ name: name.replace(/\*\*/g, ''), value: value.trim(), size: Number(value.replace(/[^\d.]/g, '')) || 0 }));
}

/** Splits off what the title block shows: the title, and a short first paragraph as its subtitle. */
export function readDocument(content, title = '') {
  let text = String(content ?? '').replace(/\r/g, '');
  // Some models send the line breaks as the two characters \n.
  if (!text.includes('\n') && text.includes('\\n')) text = text.replace(/\\n/g, '\n').replace(/\\t/g, '  ').replace(/\\"/g, '"');
  text = text.trim().replace(/^```(?:markdown|md)\s*\n([\s\S]*?)\n```$/i, '$1').replace(/^---\n[\s\S]*?\n---\n/, '');
  const tokens = marked.lexer(text, { gfm: true }).filter((token) => token.type !== 'space' && token.type !== 'def');
  const first = tokens.findIndex((token) => token.type === 'heading' && token.depth === 1);
  let heading = '';
  if (first === 0 || (first > 0 && first < 2)) heading = tokens.splice(first, 1)[0].text;
  heading = (heading || title).replace(/[*_`]/g, '').trim();
  let subtitle = '';
  if (tokens[0]?.type === 'paragraph' && tokens[0].text.length <= 220 && !/!\[|\n.*\n/.test(tokens[0].text) && tokens.length > 2) {
    subtitle = tokens.shift().text.replace(/[*_`]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\n/g, ' ');
  }
  // The document has its own title, so a second level one heading is a section.
  const depths = tokens.filter((token) => token.type === 'heading').map((token) => token.depth);
  const up = depths.length ? Math.min(...depths) - 2 : 0;
  for (const token of tokens) if (token.type === 'heading') token.depth = Math.min(4, Math.max(2, token.depth - up));
  return { title: heading, subtitle, tokens, rtl: isRightToLeft(text) };
}

export const isNumber = (text) => /^[~<>+-]?\s?[$€£]?\s?\d[\d.,]*\s?(%|x|k|m|h)?$/i.test(text.trim());

/**
 * How wide each column is, as parts of one. A column is never narrower than its longest word, so
 * words stay whole, and the rest goes to the columns with the most text. `wide`: the characters
 * that fit next to each other in the whole table.
 */
export function columnWidths({ header, rows }, wide) {
  const texts = header.map((head, i) => [head, ...rows.map((row) => row[i])].map((cell) => cell?.text ?? ''));
  const longest = (list) => Math.max(...list.map((text) => text.length));
  const least = texts.map((column) => 3.6 + 1.2 * Math.min(20, Math.max(3, longest(column.flatMap((text) => text.split(/\s+/))))));
  const wish = texts.map((column, i) => 0.01 + Math.max(0, 3.6 + Math.min(46, longest(column)) - least[i]));
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const free = Math.max(0, wide - sum(least));
  const raw = least.map((width, i) => width + (free * wish[i]) / sum(wish));
  return raw.map((width) => width / sum(raw));
}

const FORMAT_TAG = /<\/?(?:a|abbr|b|big|center|code|details|div|em|font|h[1-6]|i|li|mark|ol|p|small|span|strong|sub|summary|sup|u|ul)(?:\s[^<>]*)?\/?>/gi;
/** Models mix HTML into Markdown. Its words stay and the tags go; what is not HTML stays as it is. */
export const withoutTags = (html) =>
  html.replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/gi, '\n').replace(FORMAT_TAG, '');

/** Arabic, Hebrew, Persian and Urdu run from right to left. */
export function isRightToLeft(text) {
  const letters = text.match(/\p{L}/gu) ?? [];
  return letters.filter((letter) => /[\u0590-\u08ff\ufb1d-\ufefc]/.test(letter)).length > letters.length * 0.4;
}
