// The text of Word, Excel and PowerPoint files, with headings, lists and tables in Markdown.
import { unescape } from '../studio/xml.js';
import { unzip } from './unzip.js';

const attribute = (tag, name) => unescape(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '');
const inCell = (text) => text.replace(/\s*\n\s*/g, ' / ').replace(/\|/g, '\\|').trim();
const row = (cells) => `| ${cells.map(inCell).join(' | ')} |`;

/** Where the relationships of a part lead to: { id: name of the part or address }. */
function relations(part, name) {
  const [folder, file] = [name.slice(0, name.lastIndexOf('/') + 1), name.slice(name.lastIndexOf('/') + 1)];
  const found = {};
  for (const [tag] of part(`${folder}_rels/${file}.rels`).matchAll(/<Relationship\b[^>]*>/g)) {
    const target = attribute(tag, 'Target');
    const outside = attribute(tag, 'TargetMode') === 'External';
    found[attribute(tag, 'Id')] = outside ? target : new URL(target, `http://x/${folder}`).pathname.slice(1);
  }
  return found;
}

// ---------------------------------------------------------------- Excel

const DAY = 86_400_000;
const columnOf = (at) => [...at.replace(/\d+/g, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
const BUILT_IN = { 9: '0%', 10: '0.00%', 14: 'd', 15: 'd', 16: 'd', 17: 'd', 18: 'h', 19: 'h', 20: 'h', 21: 'h', 22: 'd h', 45: 'm:s', 46: 'h', 47: 'm:s' };

/** 'day', 'time', 'both', '%' or '' for each look that a cell can have. */
function kindsOfLooks(styles) {
  const own = Object.fromEntries([...styles.matchAll(/<numFmt\b[^>]*>/g)].map(([tag]) => [attribute(tag, 'numFmtId'), attribute(tag, 'formatCode')]));
  const looks = /<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? '';
  return [...looks.matchAll(/<xf\b[^>]*>/g)].map(([tag]) => {
    const id = attribute(tag, 'numFmtId');
    const code = (own[id] ?? BUILT_IN[id] ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    if (/%/.test(code)) return '%';
    const [day, time] = [/[dy]/i.test(code), /[hs]/i.test(code)];
    return day && time ? 'both' : day ? 'day' : time ? 'time' : /^m+$/i.test(code) ? 'day' : '';
  });
}

function shown(value, kind, from1904) {
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  if (kind === '%') return `${Number((number * 100).toPrecision(12))}%`;
  if (kind) {
    const at = new Date(Date.UTC(1899, 11, 30) + Math.round((number + (from1904 ? 1462 : 0)) * DAY / 1000) * 1000);
    if (Number.isNaN(+at)) return value;
    const [day, time] = at.toISOString().split('T');
    const clock = time.slice(0, time.slice(6, 8) === '00' ? 5 : 8);
    if (kind === 'time' && number < 1) return clock;
    return kind === 'day' || (clock === '00:00' && kind === 'both') ? day : `${day} ${clock}`;
  }
  return String(Number(number.toPrecision(15)));
}

/** The words of a cell, without the reading help that Japanese texts carry. */
const cellWords = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map(([, text = '']) => unescape(text)).join('');

/** Every sheet as { name, rows, hidden }, each row a list of texts. */
export function readSheets(file) {
  const part = unzip(file);
  const book = part('xl/workbook.xml');
  if (!book) throw new Error('This is not an Excel file.');
  const links = relations(part, 'xl/workbook.xml');
  const words = [...part('xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(([, inner = '']) => cellWords(inner));
  const kinds = kindsOfLooks(part('xl/styles.xml'));
  const from1904 = /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/.test(book);
  return [...book.matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => {
    const rows = [];
    let line = -1;
    for (const [, about, inner = ''] of part(links[attribute(tag, 'r:id')] ?? '').matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      line = Number(attribute(` ${about}`, 'r')) - 1 || line + 1;
      const cells = [];
      for (const [, look, content = ''] of inner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = attribute(look, 'r');
        const type = attribute(look, 't');
        const value = unescape(/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(content)?.[1] ?? '');
        const text = type === 's' ? (words[value] ?? '') : type === 'inlineStr' ? cellWords(content) : type === 'b' ? (value === '1' ? 'TRUE' : 'FALSE') : type === 'str' || type === 'e' || type === 'd' ? value : value && shown(value, kinds[attribute(look, 's')], from1904);
        // Programs that write a file without working it out leave the formula and no value.
        const formula = !text && /<f\b[^>]*>([\s\S]+?)<\/f>/.exec(content)?.[1];
        cells[at ? columnOf(at) : cells.length] = formula ? `=${unescape(formula)}` : text;
      }
      if (cells.some((text) => text?.trim())) rows.push({ line, cells: Array.from(cells, (text) => text ?? '') });
    }
    return { name: attribute(tag, 'name'), hidden: /hidden/i.test(attribute(tag, 'state')), rows: rows.map(({ cells }) => cells) };
  });
}

function xlsxText(file) {
  const sheets = readSheets(file).filter(({ hidden }) => !hidden);
  return sheets
    .map(({ name, rows }) => {
      const wide = Math.max(0, ...rows.map((cells) => cells.length));
      const full = (cells) => row(Array.from({ length: wide }, (_, i) => cells[i] ?? ''));
      const [head, ...rest] = rows;
      return [`## Sheet "${name}": ${rows.length} row${rows.length === 1 ? '' : 's'}`, ...(head ? [full(head), `|${'---|'.repeat(wide)}`, ...rest.map(full)] : [])].join('\n');
    })
    .join('\n\n');
}

// ---------------------------------------------------------------- Word

/** The words of a run of XML, with its line breaks and tabs. */
const said = (xml, space) =>
  [...xml.matchAll(new RegExp(`<${space}:t\\b[^>]*?(?:/>|>([\\s\\S]*?)</${space}:t>)|<${space}:(br|cr|tab)\\b[^>]*>`, 'g'))].map(([, text, mark]) => (mark ? (mark === 'tab' ? ' ' : '\n') : unescape(text ?? ''))).join('');

/** The parts of a tag that has more of its own kind inside, such as a table in a table. */
function blocks(xml, names) {
  const found = [];
  const tags = new RegExp(`<(/?)(${names.join('|')})(?=[\\s>/])[^>]*?(/?)>`, 'g');
  let open;
  let depth = 0;
  for (let tag = tags.exec(xml); tag; tag = tags.exec(xml)) {
    const [all, closes, name, empty] = tag;
    if (!open) {
      if (closes || empty) continue;
      open = { name, from: tag.index + all.length };
      depth = 1;
    } else if (name === open.name && !empty) {
      depth += closes ? -1 : 1;
      if (depth === 0) {
        found.push({ name, inner: xml.slice(open.from, tag.index) });
        open = undefined;
      }
    }
  }
  return found;
}

function wordText(xml, { headings, lists }) {
  return blocks(xml, ['w:p', 'w:tbl'])
    .map(({ name, inner }) => {
      if (name === 'w:tbl') {
        const rows = blocks(inner, ['w:tr']).map((line) => blocks(line.inner, ['w:tc']).map((one) => blocks(one.inner, ['w:p']).map((p) => said(p.inner, 'w')).filter(Boolean).join('\n')));
        const wide = Math.max(1, ...rows.map((cells) => cells.length));
        return rows.length ? `\n${[row(rows[0]), `|${'---|'.repeat(wide)}`, ...rows.slice(1).map(row)].join('\n')}\n` : '';
      }
      const text = said(inner, 'w').trim();
      if (!text) return '';
      const look = /<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(inner)?.[1];
      const level = headings[look];
      if (level) return `\n${'#'.repeat(level)} ${text}`;
      return lists.has(look) || /<w:numPr\b/.test(inner) ? `${'  '.repeat(+(/<w:ilvl\b[^>]*w:val="(\d)"/.exec(inner)?.[1] ?? 0))}- ${text}` : text;
    })
    .filter(Boolean)
    .join('\n');
}

function docxText(file) {
  const part = unzip(file);
  const body = part('word/document.xml');
  if (!body) throw new Error('This is not a Word file.');
  // The ids of headings differ from language to language, their names do not.
  const headings = {};
  const lists = new Set();
  for (const [, id, inner] of part('word/styles.xml').matchAll(/<w:style\b[^>]*w:styleId="([^"]*)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const name = /<w:name\b[^>]*w:val="([^"]*)"/.exec(inner)?.[1] ?? '';
    const level = /^heading ([1-6])$/i.exec(name)?.[1] ?? (/^title$/i.test(name) ? 1 : undefined);
    if (level) headings[id] = +level;
    else if (/^list (?:bullet|number)/i.test(name)) lists.add(id);
  }
  // What someone struck out with "Track changes" is no longer in the text.
  const clean = (xml) => xml.replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>|<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  const notes = [...clean(part('word/comments.xml')).matchAll(/<w:comment\b([^>]*)>([\s\S]*?)<\/w:comment>/g)].map(([, about, inner]) => `- ${attribute(about, 'w:author')}: ${said(inner, 'w').trim()}`);
  const text = [wordText(clean(body), { headings, lists }), ...(notes.length ? ['\n## Comments in the file', ...notes] : [])].join('\n');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

// ---------------------------------------------------------------- PowerPoint

function slideText(xml) {
  return blocks(xml, ['a:p', 'a:tbl'])
    .map(({ name, inner }) => (name === 'a:tbl' ? blocks(inner, ['a:tr']).map((line) => row(blocks(line.inner, ['a:tc']).map((one) => blocks(one.inner, ['a:p']).map((p) => said(p.inner, 'a')).join('\n')))).join('\n') : said(inner, 'a').trim()))
    .filter(Boolean)
    .join('\n');
}

function pptxText(file) {
  const part = unzip(file);
  const show = part('ppt/presentation.xml');
  if (!show) throw new Error('This is not a PowerPoint file.');
  const links = relations(part, 'ppt/presentation.xml');
  return [...show.matchAll(/<p:sldId\b[^>]*>/g)]
    .map(([tag], i) => {
      const name = links[attribute(tag, 'r:id')] ?? '';
      const notes = Object.values(relations(part, name)).find((target) => /notesSlide\d+\.xml$/.test(target));
      // The slide number on the notes page is a field, not something that the speaker wrote.
      const spoken = notes ? slideText(part(notes).replace(/<a:fld\b[\s\S]*?<\/a:fld>/g, '')) : '';
      return [`## Slide ${i + 1}`, slideText(part(name)), spoken && `Notes: ${spoken}`].filter(Boolean).join('\n');
    })
    .join('\n\n');
}

export const OFFICE = { docx: docxText, xlsx: xlsxText, pptx: pptxText };
