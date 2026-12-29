import { all, attribute, first, openParts } from './parts';

export interface Sheet {
  name: string;
  rows: string[][];
  /** It has more rows than we show. */
  more: boolean;
}

const WIDEST = 60;
const DAY = 86_400_000;
const DAY_ZERO = Date.UTC(1899, 11, 30);
/** Excel names these formats by a number only. */
const KNOWN_FORMATS: Record<number, string> = {
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  9: '0%',
  10: '0.00%',
  14: 'd/m/yyyy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm',
  19: 'h:mm',
  20: 'h:mm',
  21: 'h:mm',
  22: 'd/m/yyyy h:mm',
  37: '#,##0',
  38: '#,##0',
  39: '#,##0.00',
  40: '#,##0.00',
  45: 'mm:ss',
  46: 'h:mm:ss',
  47: 'mm:ss',
};

const columnOf = (place: string) =>
  [...place.replace(/\d/g, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) -
  1;

/** The marks around a number, without the quotes and escapes that Excel writes them with. */
const literal = (text: string) =>
  text
    .replace(/\[\$([^\]-]*)[^\]]*\]/g, '$1')
    .replace(/\[[^\]]*\]|[_*]./g, '')
    .replace(/"([^"]*)"|\\(.)/g, '$1$2');

/** A number the way its cell shows it: a date, a share, an amount of money or just the number. */
export function shownNumber(value: number, format: string): string {
  const [part] = format.split(';');
  if (!part || /general/i.test(part)) return `${Number(value.toPrecision(12))}`;
  const bare = part.replace(/"[^"]*"|\\.|[_*].|\[(?![hms]+\])[^\]]*\]/gi, '');
  if (/[dyhs]/i.test(bare) || /m/i.test(bare)) {
    const time = /[hs]/i.test(bare);
    const date = new Date(Math.round(DAY_ZERO + value * DAY));
    return date.toLocaleString(undefined, {
      timeZone: 'UTC',
      dateStyle: !time || /[dy]/i.test(bare) ? 'medium' : undefined,
      timeStyle: time ? 'short' : undefined,
    });
  }
  const [, before, digits, after] = /^([^0#?]*)([0#?.,\s]*[0#?])?(.*)$/s.exec(
    part.replace(/"[^"]*"/g, (words) => words.replace(/[0#?]/g, ''))
  )!;
  if (!digits) return `${literal(part)}`;
  const thousands = /^,+/.exec(after)?.[0].length ?? 0;
  const shown = (Math.abs(value) * (bare.includes('%') ? 100 : 1)) / 1000 ** thousands;
  const places = /\.([0#?]+)/.exec(digits)?.[1].length ?? 0;
  const number = shown.toLocaleString(undefined, {
    useGrouping: digits.includes(','),
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
  return `${value < 0 ? '-' : ''}${literal(before)}${number}${literal(after.slice(thousands))}`.trim();
}

const wordsIn = (element: Element) =>
  all(element, 't')
    .filter((word) => word.parentElement?.localName !== 'rPh')
    .map((word) => word.textContent)
    .join('');

/** The first rows of every sheet that is not hidden. */
export async function readWorkbook(bytes: Uint8Array, mostRows: number): Promise<Sheet[]> {
  const parts = openParts(bytes);
  const name = await parts.main();
  const book = await parts.xml(name);
  const places = await parts.related(name);
  const words = all(await parts.xml('xl/sharedStrings.xml').catch(() => null), 'si').map(wordsIn);
  const styles = await parts.xml('xl/styles.xml');
  const own = new Map(
    all(styles, 'numFmt').map((one) => [
      Number(attribute(one, 'numFmtId')),
      attribute(one, 'formatCode'),
    ])
  );
  const formats = all(first(styles, 'cellXfs'), 'xf').map((one) => {
    const id = Number(attribute(one, 'numFmtId'));
    return own.get(id) ?? KNOWN_FORMATS[id] ?? '';
  });
  const from1904 = /^(1|true)$/.test(attribute(first(book, 'workbookPr'), 'date1904')) ? 1462 : 0;

  const textOf = (cell: Element): string => {
    const kind = attribute(cell, 't');
    if (kind === 'inlineStr') return wordsIn(cell);
    const value = first(cell, 'v')?.textContent ?? '';
    if (kind === 's') return words[Number(value)] ?? '';
    if (kind === 'b') return value === '1' ? 'TRUE' : 'FALSE';
    if (!value || (kind && kind !== 'n')) return value;
    const format = formats[Number(attribute(cell, 's') || 0)] ?? '';
    const isDate = /[dy]/i.test(format.replace(/"[^"]*"|\[[^\]]*\]/g, ''));
    return shownNumber(Number(value) + (isDate ? from1904 : 0), format);
  };

  const sheets: Sheet[] = [];
  for (const sheet of all(book, 'sheet')) {
    if (/hidden/i.test(attribute(sheet, 'state'))) continue;
    const page = await parts.xml(places.get(attribute(sheet, 'id')) ?? '');
    const rows: string[][] = [];
    let more = false;
    for (const row of all(page, 'row')) {
      const cells: string[] = [];
      for (const cell of all(row, 'c')) {
        const place = attribute(cell, 'r');
        const column = place ? columnOf(place) : cells.length;
        if (column < WIDEST) cells[column] = textOf(cell).trim();
      }
      if (!cells.some(Boolean)) continue;
      if (rows.length === mostRows) {
        more = true;
        break;
      }
      rows.push(Array.from(cells, (cell) => cell ?? ''));
    }
    sheets.push({ name: attribute(sheet, 'name'), rows, more });
  }
  return sheets;
}
