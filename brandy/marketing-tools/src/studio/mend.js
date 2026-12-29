// Puts right what models often get wrong in the text of a document, so that nothing has to be written twice.

const LINE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const NUMBER = /^[*_~<>+-]*\s?[$€£]?\s?-?\d[\d.,]*\s?(%|x|k|m|h)?[*_]*$/i;
const DATE = /^(\d{4}-\d\d?-\d\d?|\d\d?[./]\d\d?[./]\d{2,4})$/;

function cellsOf(line) {
  const cells = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/);
  return cells.map((cell) => cell.trim());
}
const RULE = /^\s*(#|>|[-*+]\s|\d+[.)]\s|```|~~~|<)/;
/** A sentence that a model put under a table as its last row. "Total" with empty cells stays a row. */
const isNote = ([first, ...rest]) => rest.every((cell) => !cell) && first.length > 30 && /\s/.test(first);
const kindOf = (cell) => (!cell || /^(-|–|—|n\/a)$/i.test(cell) ? '' : NUMBER.test(cell) ? 'number' : DATE.test(cell) ? 'date' : 'text');

/**
 * A name such as "Search | Brand" splits a table row, and every value after it would stand in the
 * wrong column. A row with too many cells gets them joined where the columns then fit best.
 */
export function mendTables(text) {
  const lines = text.split('\n');
  let code = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) code = !code;
    if (code || i === 0 || !lines[i].includes('|') || !LINE.test(lines[i]) || !lines[i - 1].includes('|')) continue;
    const count = cellsOf(lines[i]).length;
    let end = i + 1;
    while (end < lines.length && lines[end].includes('|') && lines[end].trim()) end++;
    if (count < 2 || cellsOf(lines[i - 1]).length !== count) continue;
    const rows = lines.slice(i + 1, end).map(cellsOf);
    const kinds = [...Array(count)].map((_, column) => {
      const seen = rows.filter((row) => row.length === count).map((row) => kindOf(row[column])).filter(Boolean);
      return seen.length ? (['number', 'date'].find((kind) => seen.filter((one) => one === kind).length * 2 > seen.length) ?? 'text') : '';
    });
    rows.forEach((row, at) => {
      const extra = row.length - count;
      if (extra <= 0) return;
      let best = { points: -Infinity };
      for (let from = 0; from < count; from++) {
        const cells = [...row.slice(0, from), row.slice(from, from + extra + 1).join(' \\| '), ...row.slice(from + extra + 1)];
        const points = cells.reduce((sum, cell, column) => sum + (!kindOf(cell) ? 0 : kindOf(cell) === kinds[column] ? 1 : kinds[column] ? -1 : 0), 0) - from * 0.01;
        if (points > best.points) best = { points, cells };
      }
      lines[i + 1 + at] = `| ${best.cells.join(' | ')} |`;
    });
    if (end - i > 2 && isNote(cellsOf(lines[end - 1]))) lines[end - 1] = `\n${cellsOf(lines[end - 1])[0]}\n`;
    // Without an empty line before it, Markdown takes the text below for one more row.
    else if (lines[end]?.trim() && !RULE.test(lines[end])) lines[end] = `\n${lines[end]}`;
    i = end - 1;
  }
  return lines.join('\n');
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = '(Sun|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat)((?:day|sday|nesday|rsday|urday)?)';
const MONTH = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*';
const WRITTEN = new RegExp(`\\b${DAY}(\\.?,?\\s+\\(?)(?:${MONTH}\\.?\\s+(\\d{1,2})|(\\d{1,2})\\.?\\s+${MONTH})\\b(?:,?\\s+(\\d{4}))?`, 'gi');

/**
 * Models often take the weekdays of the wrong year. The date counts, and the day is put right.
 * Without a year it is the one nearest to today, but not when the day fits a year next to it
 * and the text is about that year.
 */
export function mendDays(text, now = new Date()) {
  const fixed = [];
  const years = [...text.matchAll(/\b(20\d\d)\b/g)].map((found) => Number(found[1]));
  const mended = text.replace(WRITTEN, (whole, short, rest, gap, before, dayAfter, dayBefore, after, year, at) => {
    const month = MONTHS.indexOf((before ?? after).slice(0, 3).toLowerCase());
    const day = Number(dayAfter ?? dayBefore);
    const said = DAYS.findIndex((name) => name.toLowerCase().startsWith(short.slice(0, 3).toLowerCase()));
    const inYear = (y) => new Date(y, month, day);
    const near = [-1, 0, 1].map((off) => now.getFullYear() + off).sort((a, b) => Math.abs(inYear(a) - now) - Math.abs(inYear(b) - now))[0];
    const right = inYear(Number(year) || near);
    if (right.getMonth() !== month || right.getDay() === said) return whole;
    if (!year && years.some((y) => y !== near && inYear(y).getDay() === said)) return whole;
    const name = DAYS[right.getDay()];
    const word = rest ? name : name.slice(0, 3);
    fixed.push(`${whole.slice(0, short.length + rest.length)} ${whole.slice(short.length + rest.length + gap.length)}`);
    return word + whole.slice(short.length + rest.length);
  });
  return { text: mended.replace(/^\s*\|.*\|\s*$/gm, (row) => mendRow(row, fixed)), fixed };
}

const WEEKDAY_CELL = new RegExp(`^(\\W*)${DAY}(\\W*)$`, 'i');
const DATE_CELL = new RegExp(`^\\W*(?:(\\d{4})-(\\d\\d)-(\\d\\d)|${MONTH}\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})|(\\d{1,2})\\.?\\s+${MONTH}\\s+(\\d{4}))\\W*$`, 'i');

/** A calendar often has the weekday and the date in two columns. */
function mendRow(row, fixed) {
  const cells = row.split('|');
  const dated = cells.map((cell) => DATE_CELL.exec(cell)).filter(Boolean);
  const named = cells.map((cell, i) => [i, WEEKDAY_CELL.exec(cell)]).filter(([, found]) => found);
  if (dated.length !== 1 || named.length !== 1) return row;
  const [, isoYear, isoMonth, isoDay, before, dayAfter, yearAfter, dayBefore, after, yearBefore] = dated[0];
  const month = isoMonth ? Number(isoMonth) - 1 : MONTHS.indexOf((before ?? after).slice(0, 3).toLowerCase());
  const right = new Date(Number(isoYear ?? yearAfter ?? yearBefore), month, Number(isoDay ?? dayAfter ?? dayBefore));
  const [at, [, open, short, rest, close]] = named[0];
  const name = DAYS[right.getDay()];
  if (right.getMonth() !== month || name.slice(0, 3).toLowerCase() === short.slice(0, 3).toLowerCase()) return row;
  fixed.push(`${short}${rest} ${dated[0][0].trim()}`);
  cells[at] = `${open}${rest ? name : name.slice(0, 3)}${close}`;
  return cells.join('|');
}
