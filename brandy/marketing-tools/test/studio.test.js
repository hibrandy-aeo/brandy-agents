import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { handle } from '../src/server.js';
import { judge, readRules } from '../src/rules.js';
import { fileName } from '../src/studio/artifact.js';
import { docx } from '../src/studio/docx.js';
import { BRANDY, contrast, readLook, saveLook, tones, toHex } from '../src/studio/look.js';
import { chartRows, isRightToLeft, readDocument } from '../src/studio/markdown.js';
import { documentPage } from '../src/studio/document.js';
import { siteColors, siteLogos } from '../src/studio/site-look.js';
import { kindOf, readSlides, sceneOf, SIZES, slidesPage } from '../src/studio/slides.js';
import { logoColors } from '../src/studio/logo-colors.js';
import { mendDays, mendTables } from '../src/studio/mend.js';
import { STUDIO_TOOLS, withDrawings } from '../src/studio/tools.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const root = mkdtempSync(path.join(tmpdir(), 'studio-'));
const config = path.join(root, 'config');
const brand = path.join(root, 'brand');
const home = process.cwd();
const jobs = path.join(config, 'brandy', 'studio', 'jobs');
const drawn = [];
let app;
let noLogo = false;

/** Stands in for the app: answers each job with the files that the real one would draw. */
function answer() {
  if (!existsSync(jobs)) return;
  for (const id of readdirSync(jobs)) {
    const dir = path.join(jobs, id);
    if (!existsSync(path.join(dir, 'job.json')) || existsSync(path.join(dir, 'done.json'))) continue;
    const job = JSON.parse(readFileSync(path.join(dir, 'job.json'), 'utf8'));
    drawn.push(job);
    const outputs = { pdf: ['document.pdf'], film: ['film.mp4'], design: [`design.${job.format}`], images: [...Array(job.count ?? 1)].map((_, i) => `slide-${String(i + 1).padStart(3, '0')}.png`) }[job.kind];
    if (job.pdf) outputs.push('slides.pdf');
    if (job.preview) outputs.push('preview.png');
    if (job.logo && !noLogo) outputs.unshift('logo.png');
    for (const file of outputs) writeFileSync(path.join(dir, file), file.endsWith('.png') ? PNG : `${file} ${job.pages?.[0]?.html ?? ''}`);
    writeFileSync(path.join(dir, 'done.tmp'), JSON.stringify({ outputs, info: { pages: 2, seconds: 12, small: [] } }));
    renameSync(path.join(dir, 'done.tmp'), path.join(dir, 'done.json'));
  }
}
const call = async (name, args, chat = 's1') => {
  const { result } = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args, _meta: { 'agent-session-id': chat } } });
  return { ...result, text: result.content[0].text, made: result.structuredContent?.brandyArtifact };
};

before(() => {
  mkdirSync(brand, { recursive: true });
  mkdirSync(path.join(config, 'brandy'), { recursive: true });
  process.env.BRANDY_CONFIG_DIR = config;
  process.chdir(brand);
  writeFileSync(path.join(brand, 'logo.png'), PNG);
  writeFileSync(path.join(config, 'brandy', 'brands.json'), JSON.stringify({ current: '', brands: [{ id: 'a', name: 'Acme', dir: process.cwd(), voice: 'dry' }] }));
  app = setInterval(answer, 15);
});
after(() => {
  clearInterval(app);
  process.chdir(home);
});

test('a document becomes a file, a card for the app and a short order for the model', async () => {
  const content = '# Plan\n\nMore visits by June.\n\n## Steps\n\n- [ ] Fix titles\n- [x] Read the site\n\n| Page | Visits |\n|---|---|\n| Home | 1,200 |';
  const made = await call('make_document', { title: 'AEO plan', content, format: 'both' });
  assert.deepEqual(made.made.files.map((f) => f.name), ['AEO plan.pdf', 'AEO plan.docx']);
  assert.equal(made.made.kind, 'document');
  assert.equal(made.made.files[0].pages, 2);
  assert.match(made.text, /two to four short sentences/);
  assert.ok(!made.text.includes('Fix titles'));
  const note = JSON.parse(readFileSync(path.join(config, 'brandy', 'artifacts', `${made.made.id}.json`), 'utf8'));
  assert.equal(note.session, 's1');
  assert.equal(readFileSync(path.join(brand, 'AEO plan.docx')).subarray(0, 2).toString(), 'PK');
  assert.deepEqual(readdirSync(jobs), []);
});

/** The parts of a zip file, read back from its bytes. */
function unzip(file) {
  const parts = {};
  for (let at = 0; file.readUInt32LE(at) === 0x04034b50; ) {
    const [size, name, extra] = [file.readUInt32LE(at + 18), file.readUInt16LE(at + 26), file.readUInt16LE(at + 28)];
    const from = at + 30 + name + extra;
    parts[file.subarray(at + 30, at + 30 + name).toString()] = inflateRawSync(file.subarray(from, from + size)).toString();
    at = from + size;
  }
  return parts;
}

test('tables become an Excel file with real dates and numbers', async () => {
  const content = '# Winter\n\nPlan for January.\n\n## Posts\n\n| Date | Time | Post | Link |\n|---|---|---|---|\n| 2027-01-31 | 09:30 | Cold & dark.<br>**Warm** cup | [Shop](https://example.com/a?b=1&c=2) |\n| 2027-02-01 | 18:00 | =1+1 | |\n\n## Budget: 2027/28\n\n| Channel | Spend | Share | Phone |\n|---|---|---|---|\n| Ads | $1,200.50 | 60% | 0151 234 |\n| Mail | $800 | 40% | +49 30 12 |';
  const made = await call('make_document', { title: 'Winter week.xlsx', content, format: 'excel' });
  assert.deepEqual(made.made.files.map(({ name, type }) => [name, type]), [['Winter week.xlsx', 'xlsx']]);
  assert.match(made.text, /sheet "Posts": 2 rows, sheet "Budget 2027 28": 2 rows/);
  const parts = unzip(readFileSync(path.join(brand, 'Winter week.xlsx')));
  const [posts, budget] = [parts['xl/worksheets/sheet1.xml'], parts['xl/worksheets/sheet2.xml']];
  assert.match(posts, /<c r="A2"[^>]*><v>46418<\/v>/); // 31 January 2027
  assert.match(posts, /<c r="B2"[^>]*><v>0\.3958\d*<\/v>/);
  assert.match(posts, /Cold &amp; dark\.\nWarm cup/);
  assert.match(posts, /<c r="C3"[^>]*t="inlineStr"><is><t[^>]*>=1\+1<\/t>/); // text, never a formula
  assert.doesNotMatch(posts, /<f>/);
  assert.match(parts['xl/worksheets/_rels/sheet1.xml.rels'], /example\.com\/a\?b=1&amp;c=2/);
  assert.match(budget, /<c r="B2"[^>]*><v>1200\.5<\/v>/);
  assert.match(budget, /<c r="C2"[^>]*><v>0\.6<\/v>/);
  assert.match(budget, /0151 234/);
  assert.match(budget, /\+49 30 12/);
  assert.match((await call('make_document', { title: 'Plan', content: '# Plan\n\nNo table.', format: 'excel' })).text, /has none/);
});

test('making it again replaces our file and never one that the user changed', async () => {
  const first = await call('make_document', { title: 'Report', content: '# Report\n\nOne.' });
  const second = await call('make_document', { title: 'Report', content: '# Report\n\nTwo.' });
  assert.equal(second.made.id, first.made.id);
  assert.equal(second.made.files[0].path, first.made.files[0].path);
  writeFileSync(first.made.files[0].path, 'notes of the user');
  const third = await call('make_document', { title: 'Report', content: '# Report\n\nThree.' });
  assert.equal(third.made.files[0].name, 'Report 2.pdf');
  assert.equal(readFileSync(first.made.files[0].path, 'utf8'), 'notes of the user');
});

test('another chat never replaces a file with the same title', async () => {
  const first = await call('make_document', { title: 'Offer', content: '# Offer\n\nOne.' });
  const other = await call('make_document', { title: 'Offer', content: '# Offer\n\nTwo.' }, 's2');
  const again = await call('make_document', { title: 'Offer', content: '# Offer\n\nThree.' }, 's2');
  assert.deepEqual([first, other, again].map(({ made }) => made.files[0].name), ['Offer.pdf', 'Offer 2.pdf', 'Offer 2.pdf']);
  assert.ok(again.made.madeAt >= other.made.madeAt);
});

test('a document takes a saved file, names a missing picture and refuses nothing at all', async () => {
  writeFileSync(path.join(brand, 'notes.md'), '# Notes\n\n![x](gone.png)\n\n![y](logo.png)');
  const made = await call('make_document', { title: 'Notes', file: 'notes.md' });
  assert.match(made.text, /could not be opened: gone\.png/);
  assert.ok(!/logo\.png/.test(made.text));
  const empty = await call('make_document', { title: 'Empty' });
  assert.equal(empty.isError, true);
});

test('a carousel comes in every size, with a PDF for LinkedIn, and gets shorter cleanly', async () => {
  const slides = [{ title: 'Hook' }, { title: 'Point', text: 'One line' }, { title: 'Try it', text: 'acme.com' }];
  const made = await call('make_post_images', { title: 'Tips', slides, sizes: ['instagram', 'linkedin'] });
  const names = made.made.files.map((f) => f.name);
  assert.ok(names.includes('instagram-1.png') && names.includes('linkedin-3.png'));
  assert.ok(names.some((name) => name.endsWith('.pdf')));
  assert.deepEqual([made.made.files[0].width, made.made.files[0].height], [1080, 1350]);
  await call('make_post_images', { title: 'Tips', slides: slides.slice(0, 2), sizes: ['instagram'] });
  assert.deepEqual(readdirSync(path.join(brand, 'Tips')).sort(), ['instagram-1.png', 'instagram-2.png']);
});

test('a video and an own design', async () => {
  const film = await call('make_video', { title: 'Reel', scenes: ['Hook', 'Why it matters', 'acme.com'] });
  assert.equal(film.made.kind, 'video');
  assert.deepEqual([film.made.files[0].width, film.made.files[0].height, film.made.files[0].seconds], [1080, 1920, 12]);
  drawn.length = 0;
  const design = await call('make_design', { title: 'Card', html: '<section class=page><img src=logo.png><img src="gone.png"></section>', width: 500, height: 400 });
  assert.match(design.text, /gone\.png/);
  assert.match(drawn[0].pages[0].html, /<img src="\/files\/0">/);
  assert.deepEqual([drawn[0].width, drawn[0].height], [500, 400]);
});

test('a drawing as SVG becomes a picture of its own shape', async () => {
  drawn.length = 0;
  writeFileSync(path.join(brand, 'chart.svg'), '<?xml version="1.0"?>\n<!-- made -->\n<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="10" height="10"/></svg>');
  const { text } = await call('make_design', { title: 'Chart', file: 'chart.svg' });
  assert.match(text, /1600x1000/);
  assert.deepEqual([drawn[0].width, drawn[0].height], [1600, 1000]);
  assert.match(drawn[0].pages[0].html, /<svg width="100%" height="100%" viewBox="0 0 800 500" xmlns="[^"]+"><rect width="10"/);
  await call('make_design', { title: 'Chart', html: '<svg viewBox="0 0 1200 600"></svg>', width: 600 });
  assert.deepEqual([drawn[1].width, drawn[1].height], [600, 300]);
});

test('a saved web page gets the logo and is looked over', async () => {
  drawn.length = 0;
  const kept = readLook().logo;
  const logo = path.join(config, 'brandy', 'studio', 'logos', 'a.png');
  mkdirSync(path.dirname(logo), { recursive: true });
  writeFileSync(logo, PNG);
  saveLook({ logo });
  const file = path.join(brand, 'page.html');
  writeFileSync(file, '<!doctype html><title>Tea</title><img src="LOGO_DATA" alt="Tea"><a href="#buy">Buy</a><div class="page-top">Hi</div>');
  const { text, made: artifact } = await call('make_design', { title: 'Page', file: 'page.html', width: 1280, height: 3000 });
  assert.equal(drawn[0].web, true);
  assert.equal(artifact.files[0].path, file);
  assert.equal(artifact.kind, 'document');
  assert.match(text, /The user has "page.html" now/);
  assert.match(readFileSync(file, 'utf8'), /<img src="data:image\/png;base64,[\w+/=]+" alt="Tea">/);
  assert.match(text, /logo is in the page now.*run no other program/s);
  writeFileSync(file, '<section class="card page"><a>1</a><img src="logo"></section>');
  await call('make_design', { title: 'Slide', file: 'page.html' });
  assert.equal(drawn[1].web, false);
  saveLook({ logo: kept });
});

test('a large logo comes back small from the app and goes into the page', async () => {
  drawn.length = 0;
  const kept = readLook().logo;
  const logo = path.join(config, 'brandy', 'studio', 'logos', 'large.png');
  mkdirSync(path.dirname(logo), { recursive: true });
  writeFileSync(logo, Buffer.concat([PNG, Buffer.alloc(70_000)]));
  saveLook({ logo });
  const file = path.join(brand, 'large.html');
  const page = '<!doctype html><title>Tea</title><img src="LOGO_DATA" alt="Tea"><a href="#buy">Buy</a>';
  writeFileSync(file, page);
  const { text, made: artifact } = await call('make_design', { title: 'Large', file: 'large.html' });
  assert.equal(drawn[0].logo, logo);
  assert.match(readFileSync(file, 'utf8'), /<img src="data:image\/png;base64,[\w+/=]{10,2000}" alt="Tea">/);
  assert.match(text, /the page is one file/);
  assert.ok(artifact.files.every(({ path: made }) => !made.endsWith('logo.png')));
  noLogo = true;
  writeFileSync(file, page);
  const { text: beside } = await call('make_design', { title: 'Large', file: 'large.html' });
  noLogo = false;
  assert.match(beside, /next to the page as "brand-logo.png"/);
  assert.match(readFileSync(file, 'utf8'), /src="brand-logo.png"/);
  saveLook({ logo: kept });
});

test('a video keeps to the length the user wants, or says why it cannot', async () => {
  drawn.length = 0;
  const scenes = ['Hook', 'Why it matters', 'acme.com'];
  const film = await call('make_video', { title: 'Timed', scenes, seconds: 10 });
  assert.equal(drawn[0].seconds, 10);
  assert.match(film.text, /make it again with the same title/i);
  const short = await call('make_video', { title: 'Timed', scenes, seconds: '6' });
  assert.match(short.text, /12 seconds.*fewer scenes/s);
  await call('make_video', { title: 'Timed', scenes });
  assert.equal(drawn[2].seconds, undefined);
});

test('a picture without words fills the slide, bright and in full', () => {
  const slides = readSlides([{ title: '', image: 'a.png' }, { title: 'New', image: 'a.png' }, { title: '', image: 'a.png' }]);
  assert.deepEqual(slides.map((slide, i) => kindOf(slide, i, slides.length)), ['photo', 'image', 'photo']);
  const html = slidesPage({ slides, size: SIZES.story, look: { ...BRANDY, headline: 'serif' }, files: (f) => f, film: true });
  const [first] = html.split('</section>');
  assert.ok(first.includes('class="photo"') && !first.includes('shade') && !first.includes('<h1'));
});

test('a brand without a look gets colors that fit it, and one with a look keeps its own', async () => {
  const describe = async () => {
    const { result } = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    return result.tools.find(({ name }) => name === 'make_post_images').inputSchema.properties.color.description;
  };
  drawn.length = 0;
  const plain = await call('make_post_images', { title: 'Plain', slides: [{ title: 'Hi' }] });
  assert.match(plain.text, /no colors yet/);
  assert.match(await describe(), /has no colors yet/);
  const green = await call('make_post_images', { title: 'Green', slides: [{ title: 'Hi' }], color: '#2f5d50', accent: 'e8a33d' });
  assert.doesNotMatch(green.text, /no colors yet/);
  assert.ok(!drawn[0].pages[0].html.includes('#2f5d50') && drawn[1].pages[0].html.includes('#2f5d50'));
  assert.equal((await call('make_post_images', { title: 'Bad', slides: [{ title: 'Hi' }], color: 'leafy' })).isError, true);
  await call('make_video', { title: 'Green reel', scenes: ['Hook', 'End'], color: '#2f5d50' });
  await call('make_document', { title: 'Green plan', content: '# Plan\n\nText', color: '#2f5d50' });
  assert.ok(drawn.slice(-2).every((job) => job.pages[0].html.includes('#2f5d50')));
  saveLook({ color: '#123456' });
  assert.match(await describe(), /names a color/);
  assert.doesNotMatch((await call('make_post_images', { title: 'Own', slides: [{ title: 'Hi' }] })).text, /no colors yet/);
});

test('the look belongs to the brand, and a new value keeps the others', async () => {
  const said = await call('brand_look', { color: '0F5C4D', accent: 'rgb(245, 196, 80)', logo: 'logo.png', headline: 'sans' });
  assert.match(said.text, /Saved for Acme/);
  const { a } = JSON.parse(readFileSync(path.join(config, 'brandy', 'looks.json'), 'utf8'));
  assert.deepEqual([a.color, a.accent, a.headline], ['#0f5c4d', '#f5c450', 'sans']);
  assert.equal(readLook().color, '#0f5c4d');
  saveLook({ accent: '#112233' });
  assert.deepEqual([readLook().color, readLook().accent, path.basename(readLook().logo)], ['#0f5c4d', '#112233', 'logo.png']);
  assert.equal((await call('brand_look', { color: 'greenish' })).isError, true);
});

test('colors can be read on every background', () => {
  for (const color of ['#7157ff', '#ffe01b', '#17171a', '#ffffff', '#ff385c', '#1ed760', '#808080']) {
    for (const [name, tone] of Object.entries(tones(color, '#f5c450'))) {
      assert.ok(contrast(tone.fg, tone.bg) >= 3, `${color} ${name}`);
      assert.ok(contrast(tone.hi, tone.bg) >= 1.8, `${color} ${name} highlight`);
      assert.notEqual(tone.pill, tone.rib, `${color} ${name} button`);
    }
  }
  assert.equal(toHex('#ABC'), '#aabbcc');
  assert.equal(toHex('red-ish'), '');
});

test('slides are read in whatever shape a model sends them', () => {
  const want = [{ title: 'A', text: 'b' }, { title: 'C', text: '' }];
  const shapes = [want, JSON.stringify(want), { slides: want }, [{ headline: 'Slide 1: A', body: 'b' }, { title: '# C' }], ['A\nb', 'C']];
  for (const shape of shapes) assert.deepEqual(readSlides(shape).map(({ title, text }) => ({ title, text })), want);
  assert.deepEqual(readSlides(undefined), []);
  assert.equal(readSlides([{ title: 'x', bullets: ['a', 'b'] }])[0].text, '- a\n- b');
});

test('small print, charts of two and numbers with a word before them', () => {
  const slides = readSlides([
    { title: 'Hook' },
    { title: 'Under 1%', text: 'of answers repeat\nSource: a study, 2026' },
    { title: 'Mentions win', text: 'Mentions: 0.66\nBacklinks: 0.22\nAcross 75,000 brands' },
    { title: 'Do this', text: '- Ask 20 questions\n- Note the sites\n- Data first' },
    { title: 'Now you' },
  ]);
  assert.deepEqual(slides.map((slide, i) => kindOf(slide, i, slides.length)), ['cover', 'stat', 'chart', 'list', 'cta']);
  assert.equal(slides[1].note, 'Source: a study, 2026');
  assert.equal(slides[2].note, 'Across 75,000 brands');
  assert.equal(slides[3].note, '');
  const html = slidesPage({ slides, size: SIZES.instagram, look: { ...BRANDY, headline: 'serif' }, files: () => '' });
  assert.ok(html.includes('data-in="count">1%</div>') && html.includes('>Under</h2>'));
});

test('every size and style draws, and words stay words', () => {
  const slides = readSlides([{ title: 'A <b>hook</b>', text: '**Bold** & "quotes"' }, { title: '3 of 10', text: 'teams' }, { title: 'Before', text: 'Before: slow\nAfter: fast' }, { title: 'acme.com' }]);
  slides.forEach((slide, i) => assert.equal(typeof kindOf(slide, i, slides.length), 'string'));
  for (const size of Object.values(SIZES)) {
    for (const style of ['bold', 'light', 'dark']) {
      const html = slidesPage({ slides, size, look: readLook(), style, files: (f) => f });
      assert.ok(html.includes('&lt;b&gt;hook&lt;/b&gt;'));
      assert.ok(!html.includes('undefined') && !html.includes('NaN'));
    }
  }
});

test('documents: charts, right to left, and no scripts', () => {
  assert.deepEqual(chartRows('Search: 40\nSocial: 25%').map((r) => r.label ?? r.name ?? r[0]), ['Search', 'Social']);
  assert.equal(isRightToLeft('یہ ایک منصوبہ ہے'), true);
  assert.equal(isRightToLeft('This is a plan'), false);
  const doc = readDocument('# T\n\nSub.\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n| a | b |\n|---|---|\n| 1 | 2 |', 'T');
  const html = documentPage(doc, { look: readLook(), files: () => '', date: 'today' });
  assert.ok(!/<script>alert/.test(html));
  assert.ok(!/href="javascript/.test(html));
  assert.ok(docx(doc, { look: readLook(), picture: () => null, date: 'today' }).length > 2000);
});

test('a page to hand out has a design with and without pictures', () => {
  const page = (text, one = true) => documentPage(readDocument(text), { look: readLook(), files: (href) => href, date: '', one });
  const text = '# Tea\n\nHello\n\n## Fresh\n\nEvery day.\n\n## Near\n\nBy the sea.\n\n## Rows\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Come by\n\nWe open at nine.';
  const html = page(text);
  assert.match(html, /<body class="\w+ one">/);
  assert.equal(html.match(/<div class="tiles">/g).length, 1);
  assert.equal(html.match(/<section class="tile">/g).length, 2);
  assert.match(html, /<section class="part"><h2>Rows/);
  assert.match(html, /<section class="act"><h2>Come by/);
  assert.match(page(text.replace('We open', '![](a.png)\n\nWe open')), /<section class="act side"><p><img src="a.png"/);
  assert.doesNotMatch(page(text, false), /class="(tile|part|act)/);
});

test('a file made again with only its title keeps its words', async () => {
  const meta = { 'agent-session-id': 'again-1' };
  const tool = (name) => STUDIO_TOOLS.find((one) => one.name === name);
  await tool('make_document').run({ title: 'Tea page', content: '# Tea\n\nFresh every day.', pages: 1 }, meta);
  await tool('make_document').run({ title: 'Tea page' }, meta);
  assert.match(drawn.at(-1).pages[0].html, /Fresh every day/);
  assert.equal(drawn.at(-1).fit, 1);
  await assert.rejects(tool('make_document').run({ title: 'Tea page' }, { 'agent-session-id': 'again-2' }), /"content" is missing/);
  const change = (...changes) => tool('make_document').run({ title: 'Tea page', changes }, meta);
  await change({ old: 'every  day', new: 'at $& nine' }, { old: 'Fresh', new: 'Warm' });
  assert.match(drawn.at(-1).pages[0].html, /Warm at \$&amp; nine/);
  await change({ old: 'nine.', new: 'ten.' });
  assert.match(drawn.at(-1).pages[0].html, /Warm at \$&amp; ten/);
  await assert.rejects(change({ old: 'cold', new: '' }), /not in the text/);
  await assert.rejects(change({ old: 'e', new: '' }), /there 2 times/);
  await tool('make_post_images').run({ title: 'Tea posts', slides: [{ title: 'Fresh tea' }] }, meta);
  await tool('make_post_images').run({ title: 'Tea posts', slides: [] }, meta);
  assert.match(drawn.at(-1).pages[0].html, /Fresh tea/);
  await assert.rejects(tool('make_post_images').run({ title: 'Other' }, meta), /"slides" is empty/);
});

test('a page takes over the pictures of posts that say the same', () => {
  const own = new Map([['filter or espresso both', 'C:\\my work\\cups.svg']]);
  assert.equal(withDrawings('## Filter or espresso?\n\nBoth.\n\n## Price\n\nLow', own), '## Filter or espresso?\n\n![](<C:/my work/cups.svg>)\n\nBoth.\n\n## Price\n\nLow');
  const pictured = '![](x.png)\n\n## Filter or espresso?\n\nBoth.';
  assert.equal(withDrawings(pictured, own), pictured);
});

test('file names work on every system', () => {
  assert.equal(fileName('Plan: Q1/Q2?'), 'Plan Q1 Q2');
  assert.equal(fileName('con'), 'con file');
  assert.equal(fileName('...'), 'Untitled');
  assert.equal(fileName('منصوبہ'), 'منصوبہ');
});

test('the colors and logo of a site', () => {
  const css = ':root{--brand-primary:#0f5c4d;--wp--preset--color--vivid-red:#cf2e2e}.btn{background:#0f5c4d}.badge{color:#f5c450}.x{color:#f5c450}.y{color:#f5c450}.z{color:#f5c450}.w{color:#f5c450}.shopify-payment-button{background:#1990c6}';
  assert.deepEqual(siteColors('<p>', css), { color: '#0f5c4d', accent: '#f5c450' });
  // A shop in black and white is not blue because its payment button is.
  assert.deepEqual(siteColors('<p>', `.btn{background:#1990c6}${'.a{color:#111}'.repeat(200)}`), { color: '#17171a', accent: '' });
  const html = '<header><img src="/img/visa-logo.png" alt="Visa"><a href="/"><img class="logo" src="/i/acme-logo.svg" alt="Acme"></a></header><link rel="apple-touch-icon" href="/touch.png">';
  assert.deepEqual(siteLogos(html, 'https://www.acme.com/').map((l) => new URL(l.url).pathname), ['/i/acme-logo.svg', '/touch.png', '/img/visa-logo.png']);
  assert.match(siteLogos('<a href="/" class="home"><svg viewBox="0 0 9 9"><path d="M0 0h9v9H0z M1 1h2v2H1z"/></svg></a>', 'https://acme.com/')[0].svg, /xmlns/);
});

test('words the user banned stay out of files too, and a file may name a blocked site', () => {
  const rules = readRules(config);
  const strict = { ...rules, on: true, bannedWords: ['guaranteed'], blockedSites: ['rival.com'] };
  const ask = (tool_input) => judge(strict, { tool_name: 'marketing__make_document', tool_input, working_dir: brand, session_id: 's' }).decision;
  assert.equal(ask({ title: 'A', content: 'Results guaranteed.' }), 'deny');
  assert.equal(ask({ title: 'A', content: 'We compared https://rival.com with ours.' }), 'allow');
  const post = (image) => judge(strict, { tool_name: 'marketing__make_post_images', tool_input: { title: 'A', slides: [{ title: 'x', image }] }, working_dir: brand, session_id: 's' }).decision;
  assert.equal(post('https://rival.com/a.png'), 'deny');
  assert.equal(post('a.png'), 'allow');
});

test('the tools stay small enough for a small model', () => {
  const size = JSON.stringify(STUDIO_TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))).length;
  assert.ok(size < 6400, `${size} characters`);
});

test('a map of dots puts every dot at its number and keeps the names apart', async () => {
  const { dotsChart, drawDots } = await import('../src/studio/dots.js');
  const lines = 'Reddit | 50 | 75 | 30 of 40 answers | #e8622a\nA & <b>B</b> | 0 | 0\nTop | 100 | 100%\nnot a dot';
  const svg = dotsChart(lines, { width: 1000, height: 800, size: 20 });
  const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(dots, [[500, 219], [38, 762], [962, 38]]);
  assert.match(svg, /A &amp; B</);
  const crowd = Array.from({ length: 12 }, (_, i) => `Publisher ${i} | ${60 + (i % 4) * 4} | ${70 + Math.floor(i / 4) * 2} | 3 of 4 answers`).join('\n');
  const boxes = [...dotsChart(crowd, { width: 1400, height: 900 }).matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="23" text-anchor="(\w+)" fill="currentColor" font-weight="700">([^<]+)/g)].map(([, x, y, anchor, name]) => ({ x: Number(x) - (anchor === 'end' ? 130 : anchor === 'middle' ? 65 : 0), y: Number(y) }));
  assert.equal(boxes.length, 12);
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) > 110 || Math.abs(a.y - b.y) > 22, JSON.stringify([a, b]))));
  assert.match(drawDots('<p>x</p><dots width="900" top="5 > 3">A | 1 | 2\nB | 3 | 4</dots>'), /^<p>x<\/p><svg/);
  drawn.length = 0;
  await call('make_design', { title: 'Map', html: '<section class=page><dots>A | 1 | 2\nB | 3 | 4</dots></section>' });
  assert.match(drawn[0].pages[0].html, /<circle/);
});

test('a name with a line in it does not move the values of its row', () => {
  const table = (rows) => mendTables(['| Campaign | Spend | Conv | ROAS |', '|---|---:|---:|---|', ...rows].join('\n')).split('\n').slice(2);
  assert.deepEqual(table(['| Search | Brand | 5,091 | 1197 | 14.1x |', '| PMax | 1,259 | 16 | 0.76x |', '| Search \\| Generic | 8,590 | 47 | 0.33x |']), ['| Search \\| Brand | 5,091 | 1197 | 14.1x |', '| PMax | 1,259 | 16 | 0.76x |', '| Search \\| Generic | 8,590 | 47 | 0.33x |']);
  const dated = mendTables('| Day | Campaign | Cost |\n|--|--|--|\n| 2026-12-01 | Search | Brand | 116 |\n| 2026-12-01 | PMax | 16 |');
  assert.match(dated, /\| 2026-12-01 \| Search \\\| Brand \| 116 \|/);
  const under = (last) => mendTables(`| Item | Cost | Share |\n|---|---|---|\n| Tea | 5 | 10% |\n${last}`);
  assert.match(under('| Costs are without tax and come from the export of 28 December. | | |\n\nNext'), /10% \|\n\nCosts are without tax and come from the export of 28 December\.\n\n\nNext/);
  assert.match(under('*Without tax.*'), /10% \|\n\n\*Without tax\.\*$/);
  assert.match(under('| Total | | |'), /10% \|\n\| Total \| \| \|$/);
  assert.match(under('## Next'), /10% \|\n## Next$/);
  const code = '```\n| a | b |\n|--|--|\n| 1 | 2 | 3 |\n```';
  assert.equal(mendTables(code), code);
});

test('weekdays fit their dates', () => {
  const now = new Date(2026, 11, 29);
  const days = (text) => mendDays(text, now).text;
  assert.equal(days('Mon Jan 5: launch. Goal by Sunday, February 1, 2027.'), 'Tue Jan 5: launch. Goal by Monday, February 1, 2027.');
  assert.equal(days('Tuesday 5 January and Tue, Dec 29'), 'Tuesday 5 January and Tue, Dec 29');
  assert.equal(days('In 2026 we met on Monday, January 5.'), 'In 2026 we met on Monday, January 5.');
  assert.equal(days('Mon Jan 5, 2026'), 'Mon Jan 5, 2026');
  assert.equal(mendDays('Sun Jan 4', now).fixed.length, 1);
  assert.equal(days('Monday (January 1, 2027)'), 'Friday (January 1, 2027)');
  assert.equal(days('| Mon | 2027-01-01 | Hello |\n| Monday | January 4, 2027 | Hi |'), '| Fri | 2027-01-01 | Hello |\n| Monday | January 4, 2027 | Hi |');
  assert.equal(days('| Monday | Tuesday | 2027-01-01 |'), '| Monday | Tuesday | 2027-01-01 |');
});

test('a calendar says itself which posts are too long', async () => {
  const sheet = (text) => `# Week\n\n| Date | Platform | Post text |\n|---|---|---|\n| 2027-01-05 | X | ${text} |\n| 2027-01-05 | LinkedIn | Hello |`;
  assert.match((await call('make_document', { title: 'Week', format: 'excel', content: sheet('Hi') })).text, /All 2 posts fit/);
  assert.match((await call('make_document', { title: 'Week', format: 'excel', content: sheet('a'.repeat(300)) })).text, /row 2 \(X, 20 too long\)/);
});

test('a number of pages is asked for and checked', async () => {
  const { text } = await call('make_document', { title: 'Report', content: '# Report\n\nText', pages: 1 });
  assert.equal(drawn.at(-1).fit, 1);
  assert.match(text, /more than the 1 asked for/);
});

test('a logo gives its strong colors', () => {
  const svg = '<svg><path fill="#7157ff"/><path fill="#7157ff"/><path fill="#ff6a2b"/><path fill="#ffffff"/><path fill="#17171a"/></svg>';
  assert.deepEqual(logoColors({ data: svg, ext: 'svg' }), ['#7157ff', '#ff6a2b']);
  assert.deepEqual(logoColors({ data: Buffer.from('not a picture'), ext: 'png' }), []);
});

test('the rows of a data file become a table without being written out', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const dir = mkdtempSync(path.join(tmpdir(), 'data-'));
  const csv = path.join(dir, 'clean ads.csv');
  writeFileSync(csv, 'Date,Name,Cost\n2026-12-01,Search | Brand,$116.82\n2026-12-02,"PMax, all",$16.37');
  const { text } = await call('make_document', { title: 'Numbers', format: 'excel', content: `# Numbers\n\n## All rows\ndata: ${csv}\n\n## Notes\nClean.` });
  assert.match(text, /sheet "All rows": 2 rows/);
  assert.match((await call('make_document', { title: 'Numbers', format: 'excel', content: 'data: C:\\no\\file.csv' })).text, /File not found/);
});

test('a tall drawing covers the whole post and gives it its background, in every size', () => {
  const svg = '<svg viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#f62"/></svg>';
  assert.deepEqual(sceneOf(svg), { color: '#ff6622', ratio: 0.8 });
  assert.equal(sceneOf(svg.replace('#f62', 'white')).color, '#ffffff');
  assert.equal(sceneOf(svg.replace('width="1080"', 'width="300"')), undefined);
  assert.equal(sceneOf('<svg viewBox="0 0 1080 770"><rect fill="#f62"/></svg>'), undefined);
  const page = (size) => slidesPage({ slides: [{ title: 'Tea', text: '', image: 'a.svg', scene: sceneOf(svg) }], size: SIZES[size], look: { color: '#111111', accent: '#ff6622' }, files: (f) => f });
  assert.match(page('instagram'), /has-scene" style="--bg:#ff6622.*--scene:1350px/);
  assert.doesNotMatch(page('instagram'), /class="sides"/);
  assert.match(page('square'), /class="sides".*border-width:0 109px/);
});

test('a picture joined to its words by a single line break still gets its place', () => {
  const page = (text) =>
    documentPage(readDocument(text), { look: readLook(), files: (href) => href, date: '', one: true }).replace(/\s*([<>])\s*/g, '$1');
  const loose = page('# Tea\n\nHello\n\n## Fresh\n\n![](a.png)\n\nEvery day.\n\n## Near\n\n![](b.png)\n\nBy the sea.\n\n## Warm\n\n![](c.png)\n\nAll year.\n\n## Come by\n\nWe open at nine.');
  assert.equal(page('# Tea\nHello\n## Fresh\n![](a.png)\nEvery day.\n## Near\n![](b.png)\nBy the sea.\n## Warm\n![](c.png)\nAll year.\n## Come by\nWe open at nine.'), loose);
  assert.equal(page('# Tea\nHello\n## Fresh\nEvery day.\n![](a.png)\n## Near\n![](b.png) By the sea.\n## Warm\nAll year.\n\n![](c.png)\n## Come by\nWe open at nine.'), loose);
  assert.match(loose, /<header class="head s hero"><p><img src="a.png"/);
  assert.equal(loose.match(/<section class="card">/g).length, 2);
});
