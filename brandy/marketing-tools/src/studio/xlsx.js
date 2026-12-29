// The Excel version of a document: every table is a sheet, with real numbers, dates and links in it.
import { textOn } from './look.js';
import { chartRows, withoutTags } from './markdown.js';
import { unescape, x } from './xml.js';
import { zip } from './zip.js';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const LONGEST_CELL = 32_767;
const WIDEST = 64;

/** The words of a cell without their Markdown, with the line breaks that <br> makes. */
function plain(tokens) {
  return (tokens ?? [])
    .map((t) => {
      if (t.type === 'br') return '\n';
      if (t.type === 'html') return withoutTags(t.text);
      if (t.type === 'image') return t.text;
      if (t.type === 'list') return t.items.map((item, i) => `${t.ordered ? `${i + 1}.` : '-'} ${item.task ? (item.checked ? '[x] ' : '[ ] ') : ''}${plain(item.tokens).trim()}`).join('\n');
      if (t.type === 'table' || t.type === 'checkbox') return '';
      return t.tokens ? plain(t.tokens) : unescape(t.text ?? t.raw ?? '');
    })
    .join('');
}

const linkOf = (tokens) => {
  const [one, more] = (tokens ?? []).filter((t) => t.raw.trim());
  return !more && one?.type === 'link' && /^(https?:|mailto:)/i.test(one.href) ? one.href : '';
};

const DAY = 86_400_000;
function dayNumber(text) {
  const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text) ?? [];
  if (!y || y < 1901) return undefined;
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === +d ? (at - Date.UTC(1899, 11, 30)) / DAY : undefined;
}
const NUMBER = /^([+-]?)([$€£]?)\s?(\d{1,3}(?:,\d{3})+|\d{1,15})(\.\d{1,10})?\s?([%€£]?)$/;

/** What Excel gets for a text: { value, kind, places, thousands }, or nothing when it has to stay a text. */
export function valueOf(text) {
  const day = dayNumber(text);
  if (day !== undefined) return { value: day, kind: 'date' };
  const time = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (time) return { value: (time[1] * 60 + +time[2]) / 1440, kind: 'time' };
  const [, sign, before, whole, part = '', after] = NUMBER.exec(text) ?? [];
  // A phone number or a postal code keeps its zero at the front.
  if (whole === undefined || /^0\d/.test(whole) || (before && after)) return undefined;
  const number = Number(`${sign}${whole.replace(/,/g, '')}${part}`);
  const more = { places: Math.max(0, part.length - 1), thousands: whole.includes(',') };
  if (after === '%') return { value: Number((number / 100).toPrecision(15)), kind: '%', ...more };
  return { value: number, kind: before ? `${before}0` : after ? `0${after}` : '0', ...more };
}

/** One format for all numbers of a kind in a column, so $750 stands as $750.00 below $1,250.50. */
function formatOf(kind, same) {
  if (kind === 'date') return 'd mmm yyyy';
  if (kind === 'time') return 'hh:mm';
  const places = Math.max(...same.map((one) => one.places));
  const decimals = places ? `.${'0'.repeat(places)}` : '';
  if (kind === '%') return `0${decimals}%`;
  const digits = kind !== '0' || same.some((one) => one.thousands) ? `#,##0${decimals}` : `0${decimals}`;
  if (kind === '0') return digits === '0' ? 'General' : digits;
  return kind.startsWith('0') ? `${digits}\\ "${kind.slice(1)}"` : `"${kind[0]}"${digits}`;
}

export const column = (n) => (n >= 26 ? column(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));

function sheetName(wanted, taken) {
  const clean = wanted.replace(/[[\]:*?/\\]+/g, ' ').replace(/\s+/g, ' ').replace(/^[' ]+|[' ]+$/g, '') || 'Sheet';
  let name = clean.slice(0, 31).trim();
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${clean.slice(0, 28).trim()} ${n}`;
  taken.add(name.toLowerCase());
  return name;
}

/** Every table with the heading above it. What stands around the tables goes on a last sheet, so nothing is lost. */
export function sheetsOf({ title, subtitle, tokens }) {
  const taken = new Set(['history']);
  const sheets = [];
  const notes = [];
  let heading = '';
  const cellOf = (tokenList) => ({ text: plain(tokenList).trim(), link: linkOf(tokenList) });
  for (const t of tokens) {
    const chart = t.type === 'code' && /^chart/i.test(t.lang ?? '') && chartRows(t.text);
    if (t.type === 'table' || chart) {
      const rows = chart ? chart.map(({ name, value }) => [{ text: name }, { text: value.replace(/\s+/g, ' ') }]) : t.rows.map((row) => row.map((c) => cellOf(c.tokens)));
      const header = chart ? ['Name', 'Value'] : t.header.map((c) => plain(c.tokens).trim());
      sheets.push({ name: sheetName(heading || title, taken), header, rows });
    } else if (t.type === 'heading') {
      heading = plain(t.tokens).trim();
      notes.push({ text: heading, head: true });
    } else if (t.type !== 'hr') {
      const text = (t.type === 'code' ? t.text : plain([t])).trim();
      if (text) notes.push({ text });
    }
  }
  const said = notes.filter((note, i) => !note.head || (notes[i + 1] && !notes[i + 1].head));
  if (sheets.length && said.some((note) => !note.head)) {
    sheets.push({ name: sheetName('Notes', taken), header: [title], rows: [...(subtitle ? [{ text: subtitle }] : []), ...said].map((note) => [note]) });
  }
  return sheets;
}

export function xlsx(doc, { look, sheets = sheetsOf(doc) }) {
  // Each look a cell can have gets a number, and the cells name that number.
  const formats = [];
  const looks = ['General|'];
  const lookOf = (format, kind = '') => {
    const key = `${format}|${kind}`;
    if (!looks.includes(key)) looks.push(key);
    if (format !== 'General' && !formats.includes(format)) formats.push(format);
    return looks.indexOf(key);
  };

  const pages = sheets.map(({ header, rows }) => {
    const links = [];
    const words = (text) => `<is><t xml:space="preserve">${x(text.slice(0, LONGEST_CELL))}</t></is>`;
    const values = header.map((_, i) => rows.map((row) => (row[i]?.text && !row[i].link && !row[i].head ? valueOf(row[i].text) : undefined)));
    const cell = ({ text, link, head }, i, r) => {
      const at = `${column(i)}${r + 2}`;
      if (!text) return `<c r="${at}" s="${lookOf('General', 'text')}"/>`;
      if (link) links.push({ at, link });
      const found = values[i][r];
      if (found) return `<c r="${at}" s="${lookOf(formatOf(found.kind, values[i].filter((one) => one?.kind === found.kind)), /^(date|time)$/.test(found.kind) ? 'day' : 'number')}"><v>${found.value}</v></c>`;
      return `<c r="${at}" s="${lookOf('General', head ? 'bold' : link ? 'link' : 'text')}" t="inlineStr">${words(text)}</c>`;
    };
    const width = (i) => {
      const lines = [header[i], ...rows.map((row) => row[i]?.text ?? '')].flatMap((text) => text.split('\n'));
      return Math.min(WIDEST, Math.max(9, ...lines.map((line) => line.length)) * 1.1 + 3);
    };
    const last = `${column(header.length - 1)}${rows.length + 1}`;
    const body = [
      `<row r="1">${header.map((text, i) => `<c r="${column(i)}1" s="${lookOf('General', values[i].some((one) => one && !/^(date|time)$/.test(one.kind)) ? 'headright' : 'head')}" t="inlineStr">${words(text)}</c>`).join('')}</row>`,
      ...rows.map((row, r) => `<row r="${r + 2}">${header.map((_, i) => cell(row[i] ?? { text: '' }, i, r)).join('')}</row>`),
    ].join('');
    return {
      links,
      xml: `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"${doc.rtl ? ' rightToLeft="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${header.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(i).toFixed(1)}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${header.length > 1 && rows.length ? `<autoFilter ref="A1:${last}"/>` : ''}${links.length ? `<hyperlinks>${links.map(({ at }, i) => `<hyperlink ref="${at}" r:id="link${i + 1}"/>`).join('')}</hyperlinks>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`,
    };
  });

  const c = (hex) => `FF${hex.slice(1).toUpperCase()}`;
  const fonts = ['', '<b/>', '<b/>', '<u/>'].map((more, i) => `<font>${more}<sz val="11"/><color rgb="${c(i === 1 ? textOn(look.color) : i === 3 ? '#0563c1' : '#141414')}"/><name val="Calibri"/><family val="2"/></font>`);
  const FONT = { head: 1, headright: 1, bold: 2, link: 3 };
  const styles = `${HEAD}<styleSheet xmlns="${MAIN}">${formats.length ? `<numFmts count="${formats.length}">${formats.map((format, i) => `<numFmt numFmtId="${i + 164}" formatCode="${x(format)}"/>`).join('')}</numFmts>` : ''}<fonts count="4">${fonts.join('')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${c(look.color)}"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD9D9DE"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${looks.length}">${looks
    .map((key, i) => {
      const [format, kind] = key.split(/\|(?=[a-z]*$)/);
      if (!i) return '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>';
      return `<xf numFmtId="${format === 'General' ? 0 : formats.indexOf(format) + 164}" fontId="${FONT[kind] ?? 0}" fillId="${kind.startsWith('head') ? 2 : 0}" borderId="${kind.startsWith('head') ? 0 : 1}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${/^(number|headright)$/.test(kind) ? 'right' : 'left'}" vertical="${kind.startsWith('head') ? 'center' : 'top'}" indent="1"${/^(number|day)$/.test(kind) ? '' : ' wrapText="1"'}/></xf>`;
    })
    .join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  const rels = (inner) => `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${inner}</Relationships>`;
  const rel = (id, type, target, outside) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${x(target)}"${outside ? ' TargetMode="External"' : ''}/>`;
  const type = (part, kind) => `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${kind}+xml"/>`;
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('xl/workbook.xml', 'sheet.main')}${pages.map((_, i) => type(`xl/worksheets/sheet${i + 1}.xml`, 'worksheet')).join('')}${type('xl/styles.xml', 'styles')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', rels(`${rel('r1', 'officeDocument', 'xl/workbook.xml')}<Relationship Id="r2" Type="${PACKAGE}/relationships/metadata/core-properties" Target="docProps/core.xml"/>`)],
    ['docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(doc.title)}</dc:title><dc:creator>${x(look.name)}</dc:creator></cp:coreProperties>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map(({ name }, i) => `<sheet name="${x(name)}" sheetId="${i + 1}" r:id="sheet${i + 1}"/>`).join('')}</sheets>${sheets.some(({ header, rows }) => header.length > 1 && rows.length) ? `<definedNames>${sheets.map(({ name, header, rows }, i) => (header.length > 1 && rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${x(`'${name.replace(/'/g, "''")}'!$A$1:$${column(header.length - 1)}$${rows.length + 1}`)}</definedName>` : '')).join('')}</definedNames>` : ''}</workbook>`],
    ['xl/_rels/workbook.xml.rels', rels(pages.map((_, i) => rel(`sheet${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') + rel('styles', 'styles', 'styles.xml'))],
    ['xl/styles.xml', styles],
    ...pages.map(({ xml }, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
    ...pages.flatMap(({ links }, i) => (links.length ? [[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, rels(links.map(({ link }, n) => rel(`link${n + 1}`, 'hyperlink', link, true)).join(''))]] : [])),
  ]);
}
