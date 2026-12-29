// Makes an ads export fit to count with: one kind of date, one name per campaign, every row once.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const NAMES = { $: 'USD', '€': 'EUR', '£': 'GBP' };
const SIGNS = { USD: '$', EUR: '€', GBP: '£' };
const moneyOf = (text) => {
  const [found] = /[$€£]|\b(?:USD|EUR|GBP|CAD|AUD|CHF|PKR|INR|AED)\b/i.exec(text ?? '') ?? [];
  return found ? NAMES[found] ?? found.toUpperCase() : '';
};
const keyOf = (name) => String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const two = (part) => String(part).padStart(2, '0');

/** Turns 12/28/2026 into 2026-12-28, once the file itself shows which part is the day. */
function dateReader(texts) {
  const parts = texts.map((text) => /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)).filter(Boolean);
  const dayFirst = parts.some(([, a]) => a > 12);
  const monthFirst = parts.some(([, , b]) => b > 12);
  return (text) => {
    const [, a, b, year] = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text) ?? [];
    return !year || dayFirst === monthFirst ? text : dayFirst ? `${year}-${two(b)}-${two(a)}` : `${year}-${two(a)}-${two(b)}`;
  };
}

/** rows: { item, campaign, date, cost, clicks, impressions, conv, value, raw, costText } */
export function cleanAds(rows) {
  const notes = [];
  const dates = dateReader(rows.map((row) => row.date));
  const changedDates = rows.filter((row) => dates(row.date) !== row.date).length;
  if (changedDates) notes.push(`${changedDates} dates were written another way and are now year-month-day.`);

  const names = new Map();
  const variants = new Map();
  const nameOf = (name) => {
    const key = keyOf(name) || name;
    if (!names.has(key)) names.set(key, name.trim());
    variants.set(key, (variants.get(key) ?? new Set()).add(name.trim()));
    return names.get(key);
  };
  const seen = new Set();
  let twice = 0;
  let twiceCost = 0;
  const clean = [];
  for (const row of rows) {
    const one = { ...row, item: nameOf(row.item), campaign: row.campaign && nameOf(row.campaign), date: dates(row.date) };
    // Without a day in it, two equal rows can be two different days.
    const same = row.date && [one.date, one.item, one.campaign, ...row.raw].join('\u0000');
    if (same && seen.has(same)) {
      twice++;
      twiceCost += row.cost;
    } else clean.push(one);
    seen.add(same);
  }
  const joined = [...variants.values()].filter((all) => all.size > 1).map((all) => [...all].join(' = '));
  if (joined.length) notes.push(`Same campaign, written differently, counted as one: ${joined.slice(0, 5).join('; ')}.`);
  if (twice) notes.push(`${twice} row${twice === 1 ? ' was' : 's were'} in the file twice and counted once (${twiceCost.toFixed(2)} of spend).`);

  const money = new Map();
  for (const { costText } of rows) if (moneyOf(costText)) money.set(moneyOf(costText), (money.get(moneyOf(costText)) ?? 0) + 1);
  if (money.size > 1) notes.push(`MORE THAN ONE CURRENCY in the cost: ${[...money].map(([name, count]) => `${name} in ${count} rows`).join(', ')}. The sums below add them up as they are, so change them into one currency first.`);
  const [currency = ''] = money.size === 1 ? money.keys() : [];
  return { rows: clean, notes, sign: SIGNS[currency] ?? '' };
}

export function totalsOf(rows) {
  const all = new Map();
  for (const row of rows) {
    const key = `${row.item}\u0000${row.campaign}`;
    const sum = all.get(key) ?? { item: row.item, campaign: row.campaign, cost: 0, clicks: 0, impressions: 0, conv: 0, value: 0 };
    for (const part of ['cost', 'clicks', 'impressions', 'conv', 'value']) sum[part] += row[part] || 0;
    all.set(key, sum);
  }
  return [...all.values()].sort((a, b) => b.cost - a.cost);
}

/** What one conversion is said to be worth differs a lot between campaigns: a question for the client. */
export function oddValues(totals) {
  const worth = totals.filter(({ conv, value }) => conv && value).map(({ item, conv, value }) => ({ item, each: value / conv }));
  const middle = worth.map(({ each }) => each).sort((a, b) => a - b)[Math.floor(worth.length / 2)];
  const odd = worth.filter(({ each }) => each > middle * 3 || each < middle / 3);
  return worth.length > 2 && odd.length ? `One conversion is worth ${odd.slice(0, 3).map(({ item, each }) => `${Math.round(each)} in "${item}"`).join(', ')}, but ${Math.round(middle)} elsewhere. Ask whether they count the same thing.` : '';
}

/** Keeps the clean rows in a file, so that nobody has to write them again for an Excel file. */
export function keepRows(rows, { sign, has }) {
  const columns = [
    ['Date', has.date, ({ date }) => date],
    ['Campaign', has.campaign, ({ campaign }) => campaign],
    [has.campaign ? 'Item' : 'Name', true, ({ item }) => item],
    ['Impressions', has.impressions, ({ impressions }) => impressions || 0],
    ['Clicks', has.clicks, ({ clicks }) => clicks || 0],
    ['Cost', true, ({ cost }) => `${sign}${(cost || 0).toFixed(2)}`],
    ['Conversions', true, ({ conv }) => conv || 0],
    ['Conversion value', has.value, ({ value }) => `${sign}${(value || 0).toFixed(2)}`],
  ].filter(([, wanted]) => wanted);
  const cell = (text) => (/[",\n]/.test(text) ? `"${String(text).replace(/"/g, '""')}"` : String(text));
  const folder = join(tmpdir(), 'brandy-data');
  mkdirSync(folder, { recursive: true });
  for (const old of readdirSync(folder)) if (Date.now() - statSync(join(folder, old)).mtimeMs > 7 * 86_400_000) rmSync(join(folder, old), { force: true });
  const file = join(folder, `clean-ads-${Date.now().toString(36)}.csv`);
  writeFileSync(file, [columns.map(([name]) => name), ...rows.map((row) => columns.map(([, , of]) => of(row)))].map((row) => row.map(cell).join(',')).join('\n'));
  return file;
}
