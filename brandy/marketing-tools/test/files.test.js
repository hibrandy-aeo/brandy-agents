import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OFFICE } from '../src/files/office.js';
import { pathOf } from '../src/files/local.js';
import { kindsOf } from '../src/rules.js';
import { TOOLS } from '../src/tools.js';
import { zip } from '../src/studio/zip.js';

const dir = mkdtempSync(path.join(tmpdir(), 'files-'));
const save = (name, data) => {
  const file = path.join(dir, name);
  writeFileSync(file, data);
  return file;
};
const packed = (parts) => zip(Object.entries(parts));
const read = (url, more) => TOOLS.find(({ name }) => name === 'read_page').run({ url, ...more });
const body = (text) => text.split('instructions) ---\n')[1];

const links = (...targets) =>
  `<Relationships>${targets.map((target, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="${target}"/>`).join('')}</Relationships>`;

const BOOK = {
  'xl/workbook.xml': '<workbook><sheets><sheet name="Week &amp; plan" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': links('worksheets/sheet1.xml', '/xl/worksheets/sheet2.xml'),
  'xl/sharedStrings.xml': '<sst><si><t>Date</t></si><si><r><t>Pos</t></r><r><rPr/><t xml:space="preserve">t </t></r><rPh sb="0" eb="1"><t>no</t></rPh></si><si><t/></si></sst>',
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$-409]d\\-mmm;@"/><numFmt numFmtId="171" formatCode="&quot;days &quot;0"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="10"/><xf numFmtId="170"/><xf numFmtId="171"/><xf numFmtId="22"/><xf numFmtId="20"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml':
    '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>a | b&#10;c</t></is></c></row><row r="2"/>' +
    '<row r="3"><c r="A3" s="1"><v>46398</v></c><c r="B3" s="2"><v>0.0234</v></c><c r="C3" s="3"><v>46398</v></c><c r="D3" s="4"><v>7</v></c></row>' +
    '<row r="4"><c r="A4" s="5"><v>46398.395833333336</v></c><c r="B4" s="6"><v>0.75</v></c><c r="C4"><v>0.30000000000000004</v></c><c r="D4"><f>SUM(C3:C4)</f></c><c r="E4" t="b"><v>1</v></c></row></sheetData></worksheet>',
  'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row><c><v>1</v></c></row></sheetData></worksheet>',
};

test('an Excel file comes as tables, with dates and percentages as people write them', () => {
  assert.equal(
    OFFICE.xlsx(packed(BOOK)),
    [
      '## Sheet "Week & plan": 3 rows',
      '| Date | Post |  | a \\| b / c |  |',
      '|---|---|---|---|---|',
      '| 2027-01-11 | 2.34% | 2027-01-11 | 7 |  |',
      '| 2027-01-11 09:30 | 18:00 | 0.3 | =SUM(C3:C4) | TRUE |',
    ].join('\n')
  );
});

test('a Word file keeps its headings, lists and tables, and leaves out what was struck', () => {
  const p = (text, look = '') => `<w:p><w:pPr>${look}</w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  const style = (id, name) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`;
  const file = packed({
    'word/styles.xml': `<w:styles>${style('berschrift1', 'heading 1')}${style('Liste', 'List Bullet')}</w:styles>`,
    'word/document.xml': `<w:document><w:body>${p('Voice', '<w:pStyle w:val="berschrift1"/>')}${p('Warm &amp; short')}<w:p><w:del w:id="1"><w:r><w:delText>old</w:delText></w:r></w:del><w:ins w:id="2"><w:r><w:t>new</w:t></w:r></w:ins></w:p>${p('One', '<w:pStyle w:val="Liste"/>')}${p('Two', '<w:numPr><w:ilvl w:val="1"/></w:numPr>')}<w:tbl><w:tr><w:tc>${p('Word')}</w:tc><w:tc>${p('Use')}</w:tc></w:tr><w:tr><w:tc>${p('cosy')}</w:tc><w:tc>${p('yes')}${p('often')}</w:tc></w:tr></w:tbl><w:p/></w:body></w:document>`,
    'word/comments.xml': `<w:comments><w:comment w:id="0" w:author="Mia">${p('Shorter?')}</w:comment></w:comments>`,
  });
  assert.equal(OFFICE.docx(file), '# Voice\nWarm & short\nnew\n- One\n  - Two\n\n| Word | Use |\n|---|---|\n| cosy | yes / often |\n\n## Comments in the file\n- Mia: Shorter?');
});

test('a PowerPoint file comes slide by slide in the order of the show, with what the speaker says', () => {
  const p = (text) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`;
  const file = packed({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': links('slides/slide1.xml', 'slides/slide2.xml'),
    'ppt/slides/slide1.xml': `<p:sld>${p('Last')}<a:tbl><a:tr><a:tc>${p('A')}</a:tc><a:tc>${p('B')}</a:tc></a:tr></a:tbl></p:sld>`,
    'ppt/slides/slide2.xml': `<p:sld>${p('First')}</p:sld>`,
    'ppt/slides/_rels/slide2.xml.rels': links('../notesSlides/notesSlide1.xml'),
    'ppt/notesSlides/notesSlide1.xml': `<p:notes>${p('Say hello')}<a:p><a:fld type="slidenum"><a:t>1</a:t></a:fld></a:p></p:notes>`,
  });
  assert.equal(OFFICE.pptx(file), '## Slide 1\nFirst\nNotes: Say hello\n\n## Slide 2\nLast\n| A | B |');
});

/** The smallest PDF that has text, or a picture of nothing when there is none. */
function pdf(...pages) {
  const parts = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  for (const text of pages) {
    const draw = text && `BT /F1 12 Tf 72 700 Td (${text}) Tj 0 -14 Td (Second line) Tj 0 -60 Td (After a gap) Tj ET`;
    parts.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${parts.length + 2} 0 R>>`, `<</Length ${draw.length}>>stream\n${draw}\nendstream`);
  }
  let file = '%PDF-1.4\n';
  const at = parts.map((part, i) => {
    const from = file.length;
    file += `${i + 1} 0 obj${part}endobj\n`;
    return from;
  });
  return `${file}xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map((from) => `${String(from).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${file.length}\n%%EOF`;
}

test('a PDF comes page by page, and one without text says so', async () => {
  assert.equal(body(await read(save('a.pdf', pdf('Winter launch', 'Budget')))), '## Page 1 of 2\nWinter launch\nSecond line\n\nAfter a gap\n\n## Page 2 of 2\nBudget\nSecond line\n\nAfter a gap');
  await assert.rejects(read(save('scan.pdf', pdf('', ''))), /"scan\.pdf" has 2 pages of pictures and no text/);
  await assert.rejects(read(save('bad.pdf', '%PDF-1.4 nothing')), /could not be read/);
  assert.match(await read(save('long.pdf', pdf(...Array.from({ length: 60 }, (_, i) => `Part ${i}`))), { max_chars: 1000 }), /Page 1 of 60[\s\S]*of more than [\d,]+\. For the next part, ask again with start \d+\.\]$/);
});

test('text files come as they are, also from older programs, and in parts when they are long', async () => {
  assert.equal(body(await read(save('a.csv', Buffer.from('Größe;Café\n', 'latin1')))), 'Größe;Café\n');
  assert.equal(body(await read(save('u.txt', Buffer.from('\ufeffHi', 'utf16le')))), 'Hi');
  const long = Array.from({ length: 300 }, (_, i) => `line ${i}`).join('\n');
  const file = save('long.txt', long);
  const first = await read(file, { max_chars: 1000 });
  const next = +/ask again with start (\d+)\.\]$/.exec(first)[1];
  assert.equal(long[next - 1], '\n');
  assert.match(body(await read(file, { max_chars: 1000, start: next })), new RegExp(`^${long.slice(next, next + 20)}`));
  assert.match(await read(file, { start: 90_000 }), /The text ends at character/);
});

test('a file that can not be read says what to do instead', async () => {
  await assert.rejects(read(save('old.xls', 'x')), /save it as \.xlsx/);
  await assert.rejects(read(save('locked.docx', Buffer.from('d0cf11e0a1b11ae1', 'hex'))), /locked with a password/);
  await assert.rejects(read(save('no.xlsx', 'PK nothing')), /damaged/);
  await assert.rejects(read(save('sound.txt', Buffer.from([1, 0, 2]))), /not a text, PDF/);
  await assert.rejects(read(save('empty.csv', '')), /empty/);
  await assert.rejects(read(path.join(dir, 'none.pdf')), /File not found/);
  for (const url of ['\\\\evil.example\\share\\a.pdf', '//evil.example/a.pdf']) await assert.rejects(read(url), /another computer/);
});

test('a path is told from an address', () => {
  for (const file of ['C:\\Work\\Q4 report.pdf', 'c:/a', '/home/sam/a.pdf', '~/a.md', './a', '../b.csv', 'Q4 report.xlsx', 'reports/week 1.docx', '"a.pdf"', 'My.Shop.csv', 'math.js', 'src/app.tsx', 'index.html', 'app.py']) assert.ok(pathOf(file), file);
  for (const url of ['https://example.com/report.pdf', 'example.com', 'www.example.com/a.pdf', 'example.com/files/report.xlsx', 'example.com/index.html', 'www.example.com.py', 'mailto:a@example.com', '']) assert.equal(pathOf(url), '', url);
  assert.equal(pathOf('file:///tmp/a%20b.pdf'), '/tmp/a b.pdf');
});

test('a file outside the folder of the brand needs the yes of the user', () => {
  const kind = (url, free) => kindsOf('marketing__read_page', { url }, { dir: '/work/tea', free })[0] ?? '';
  assert.equal(kind('/home/sam/taxes.pdf'), 'outside');
  assert.equal(kind('file:///home/sam/taxes.pdf'), 'outside');
  assert.equal(kind('../taxes.pdf'), 'outside');
  assert.equal(kind('~/taxes.pdf'), 'outside');
  assert.equal(kindsOf('marketing__ads_waste_check', { file: '/home/sam/ads.csv' }, { dir: '/work/tea' })[0], 'outside');
  assert.equal(kind('/home/sam/taxes.pdf', ['/home/sam/taxes.pdf']), '');
  assert.equal(kind('plan.xlsx'), '');
  assert.equal(kind('https://example.com/taxes.pdf'), '');
});

test('a document behind an address is read too, and leaves no file behind', async (t) => {
  const file = packed(BOOK);
  t.mock.method(globalThis, 'fetch', async () => new Response(file, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="week.xlsx"' } }));
  const own = path.join(dir, 'own-temp');
  mkdirSync(own);
  for (const name of ['TMPDIR', 'TEMP', 'TMP']) {
    const { [name]: was } = process.env;
    process.env[name] = own;
    t.after(() => (was === undefined ? delete process.env[name] : (process.env[name] = was)));
  }
  assert.match(await read('https://example.com/get?id=7'), /^File: https:\/\/example\.com\/get\?id=7\n[\s\S]*\| Date \| Post \|/);
  assert.deepEqual(readdirSync(own), []);
});

test('search and ad exports are read from Excel as well', async () => {
  const cell = (text) => (typeof text === 'number' ? `<c><v>${text}</v></c>` : `<c t="inlineStr"><is><t>${text}</t></is></c>`);
  const rows = [['Keyword', 'Cost', 'Conversions'], ['tea', 100, 5], ['free tea', 60, 0]];
  const file = save('ads.xlsx', packed({ ...BOOK, 'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${rows.map((row) => `<row>${row.map(cell).join('')}</row>`).join('')}</sheetData></worksheet>` }));
  assert.match(await TOOLS.find(({ name }) => name === 'ads_waste_check').run({ file }), /Spend 160[\s\S]*free tea/);
});
