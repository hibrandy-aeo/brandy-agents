// The tools that make files: documents, posts, videos, own designs, and the brand's look.
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../../vendor/ghost-urls/parse.js';
import { jobOf } from '../job.js';
import { keep } from './artifact.js';
import { documentFooter, documentPage } from './document.js';
import { docx, pictureSize } from './docx.js';
import { drawDots } from './dots.js';
import { readLook, saveLook, toHex } from './look.js';
import { readDocument } from './markdown.js';
import { mendDays, mendTables } from './mend.js';
import { onDisk } from './pictures.js';
import { fileList, render } from './render.js';
import { bare, readSlides, sceneOf, SIZES, slidesPage } from './slides.js';
import { lookFromSite } from './site-look.js';
import { sheetsOf, xlsx } from './xlsx.js';
import { here } from '../here.js';
import { longPosts } from '../post.js';

const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const LONGEST = 60;
const NOT_FOUND = 'Left out because the picture could not be opened';
const SHOWN = 'The user sees it in the chat as a card and can open it there. Its size and length are checked, so run no commands on it. To change it, make it again with the same title: that replaces it. Do not repeat its content and do not describe the file.';
/** Everything a job drew, in one small picture that goes back to the model with the answer. */
const LOOK = 'look.jpg';
const seenIn = (outputs) => {
  const file = outputs.find((name) => name.endsWith(LOOK));
  return file ? { picture: readFileSync(file).toString('base64') } : {};
};
const JUDGE = 'The picture with this answer shows the result. Look at it: if words overlap, are cut off or hard to read, fix that and make it again with the same title. When you only changed a drawing in its file, the title alone is enough, and the rest stays as it was. Otherwise it is done, so open no file.';
const FIRST_PAGE = 'The picture with this answer shows the first page. The other pages follow the same layout, and you wrote their words, so it is done: open no file.';
const NO_COLORS = 'The brand has no colors yet, so this has the ones of Brandy. If others fit the brand better, make it again with color and accent.';

function localPath(value) {
  let file = String(value ?? '').trim().replace(/^["'<]|["'>]$/g, '');
  if (!file || /^(https?|data):/i.test(file)) return '';
  if (/^file:/i.test(file)) {
    try {
      file = fileURLToPath(file);
    } catch {
      return '';
    }
  }
  if (file.startsWith('~')) file = path.join(homedir(), file.slice(1));
  return path.resolve(here(), file);
}
function picture(value) {
  const file = onDisk(value) || localPath(value);
  return file && PICTURE.test(file) && statSync(file, { throwIfNoEntry: false })?.isFile() ? file : '';
}
/** Pictures from the web are fetched first, because the drawing itself has no network. */
const fetchPictures = (addresses) => Promise.all([...new Set(addresses)].filter((address) => /^https?:/i.test(address)).map((address) => onDisk.fetch(address)));
/** What the file is called. Models sometimes add the ending themselves. */
const called = (title) => bare(title).replace(/\.(pdf|docx?|xlsx?|png|jpe?g|mp4|md|html?)$/i, '');
const today = () => new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
/** Paper differs between the Americas and everywhere else. */
const paper = () => (/^America\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'Letter' : 'A4');
const listOf = (value) => (Array.isArray(value) ? value : String(value ?? '').split(/[,\s]+/)).map((v) => String(v).trim().toLowerCase()).filter(Boolean);
const yes = (value) => value === true || /^(true|yes)$/i.test(String(value ?? ''));

function hexOf(value) {
  const color = toHex(value);
  if (!color) throw new Error(`"${value}" is not a color code. Use one like #7157ff.`);
  return color;
}
const tried = new Set();
/** A brand with a website and no colors yet gets them from there, once, before the first file. */
async function knownLook() {
  const look = readLook();
  if (look.own || !look.website || tried.has(look.website)) return look;
  tried.add(look.website);
  const found = await Promise.race([lookFromSite(look.website).catch(() => null), new Promise((done) => setTimeout(done, 20_000).unref())]);
  if (!found?.look.color) return look;
  saveLook(found.look);
  return readLook();
}
/** The look of the brand, or the colors that were asked for just this file. */
async function lookWith({ color, accent }) {
  const look = await knownLook();
  if (!color && !accent) return look;
  return { ...look, color: color ? hexOf(color) : look.color, accent: accent ? hexOf(accent) : color ? '' : look.accent, own: true };
}

/** A line "data: file.csv" becomes the table that is in the file, so a model does not have to write out what a file already says. */
const withData = (text) =>
  text.replace(/^[ \t]*`?data:[ \t]*(.+?\.csv)`?[ \t]*$/gim, (_, name) => {
    const from = localPath(name);
    if (!from || !existsSync(from)) throw new Error(`File not found: ${name}`);
    const [header = [], ...rows] = parseCsv(readFileSync(from, 'utf8').replace(/^\uFEFF/, '')).filter((row) => row.some((part) => part.trim()));
    const line = (row) => `| ${header.map((_, i) => String(row[i] ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()).join(' | ')} |`;
    return `\n${[line(header), `|${header.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n')}\n`;
  });

const orders = new Map();
const ORDERS_KEPT = 100;

const orderKey = (kind, title, meta) => JSON.stringify([jobOf(meta), kind, sameWords(title)]);
const loose = (text) => new RegExp(String(text).trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g');

/** A few words changed in a long document, without writing all of it again. */
function changed({ changes, ...input }, meta) {
  const list = (Array.isArray(changes) ? changes : []).filter((change) => String(change?.old ?? '').trim());
  if (!list.length || input.content) return input;
  const before = orders.get(orderKey('document', input.title, meta));
  if (!before?.content) throw new Error('There is no document with this title here yet, or it was made too long ago. Give its full text in "content".');
  let { content } = before;
  for (const { old, new: now = '' } of list) {
    const found = content.match(loose(old))?.length ?? 0;
    if (found !== 1) throw new Error(`Nothing was changed: "${String(old).slice(0, 80)}" is ${found ? `there ${found} times. Take more words around it` : 'not in the text. Copy the words as you wrote them'}.`);
    content = content.replace(loose(old), () => String(now));
  }
  return { ...before, ...input, content };
}

/** Made again with nothing but its title, a file keeps its words. A model that only mended a drawing need not write them again. */
function asBefore(kind, input, words, meta) {
  const job = jobOf(meta);
  if (!job) return input;
  const key = orderKey(kind, input.title, meta);
  const isWhole = words.some((name) => input[name]?.length > 0);
  const order = isWhole ? input : { ...orders.get(key), ...Object.fromEntries(Object.entries(input).filter(([, value]) => value?.length !== 0)) };
  if (isWhole) {
    orders.delete(key);
    orders.set(key, input);
    if (orders.size > ORDERS_KEPT) orders.delete(orders.keys().next().value);
  }
  return order;
}

/** What the posts of a job show, by their titles. A page to hand out on the same subject shows it as well. */
const drawings = new Map();
const JOBS_KEPT = 50;
const sameWords = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function keepDrawings(job, slides) {
  if (!job) return;
  const own = drawings.get(job) ?? new Map();
  drawings.delete(job);
  for (const { title, image } of slides) {
    const file = image && sameWords(title).length > 7 && picture(image);
    if (file) own.set(sameWords(title), file);
  }
  drawings.set(job, own);
  if (drawings.size > JOBS_KEPT) drawings.delete(drawings.keys().next().value);
}

/** Puts the picture of a post under the heading that says the same, unless the page has pictures of its own. */
export function withDrawings(text, own) {
  if (/!\[[^\]]*\]\(/.test(text)) return text;
  return text.replace(/^## +(.+)$/gm, (line, heading) => {
    const words = sameWords(heading);
    const [, image] = [...own].find(([title]) => words.length > 7 && (title.startsWith(words) || words.startsWith(title))) ?? [];
    return image ? `${line}\n\n![](<${image.replace(/\\/g, '/')}>)` : line;
  });
}

async function makeDocument(input, meta) {
  const { title, content, file, format, pages, ...colors } = asBefore('document', changed(input, meta), ['content', 'file'], meta);
  let text = String(content ?? '');
  if (!text.trim() && file) {
    const from = localPath(file);
    if (!from || !existsSync(from)) throw new Error(`File not found: ${file}`);
    text = readFileSync(from, 'utf8');
  }
  if (!text.trim()) throw new Error('"content" is missing. Put the full text of the document there, in Markdown.');
  const look = await lookWith(colors);
  const days = mendDays(mendTables(withData(text.replace(/\r/g, ''))));
  text = days.text;
  const most = Math.max(0, Math.round(Number(pages)) || 0);
  const from = most === 1 ? drawings.get(jobOf(meta)) : undefined;
  if (from) text = withDrawings(text, from);
  const doc = readDocument(text, title);
  doc.title ||= 'Document';
  const wants = listOf(format).join(' ');
  const excel = /excel|xlsx?|sheet/.test(wants);
  const word = /word|docx?|both/.test(wants);
  const pdf = (!word && !excel) || /pdf|both/.test(wants);
  const sheets = excel ? sheetsOf(doc) : [];
  if (excel && !sheets.length) throw new Error('An Excel file is made of tables, and "content" has none. Put the data in one or more Markdown tables, with a ## heading above each.');
  const { files, add } = fileList();
  const missing = [];
  const pick = (href) => {
    const found = picture(href);
    if (!found) missing.push(href);
    return found;
  };
  await fetchPictures([...text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)].map((found) => found[1]));
  // A page to hand out or to keep has no date, a report has one.
  const date = most === 1 ? '' : today();
  const page = documentPage(doc, { look, date, one: most === 1, files: (href) => add(href === look.logo ? href : pick(href)) });
  const { outputs, info, clean } = await render({ kind: 'pdf', pages: [{ html: page }], files, paper: paper(), footer: most === 1 ? '<span></span>' : documentFooter(doc.title, look), preview: true, fit: most });
  try {
    const drawn = [];
    if (pdf) drawn.push({ from: outputs[0], type: 'pdf', pages: info.pages });
    if (word) {
      const made = `${outputs[0]}.docx`;
      writeFileSync(made, docx(doc, { look, date, picture: pick, paper: paper() }));
      drawn[format && /^word|^docx?/.test(wants) ? 'unshift' : 'push']({ from: made, type: 'docx', pages: info.pages });
    }
    if (excel) {
      const made = `${outputs[0]}.xlsx`;
      writeFileSync(made, xlsx(doc, { look, sheets }));
      drawn.unshift({ from: made, type: 'xlsx' });
    }
    const artifact = keep({ title: called(title) || doc.title, kind: 'document', drawn, preview: outputs[1], session: jobOf(meta) });
    const size = excel ? sheets.map(({ name, rows }) => `sheet "${name}": ${rows.length} row${rows.length === 1 ? '' : 's'}`).join(', ') : `${info.pages} page${info.pages === 1 ? '' : 's'}`;
    const { count, long } = longPosts(sheets);
    const seen = pdf ? seenIn(outputs) : {};
    return {
      text: [
        `Made ${artifact.files.map((f) => `"${f.name}"`).join(' and ')} (${size}).`,
        missing.length ? `${NOT_FOUND}: ${[...new Set(missing)].join(', ')}.` : '',
        most && pdf && info.pages > most ? `That is more than the ${most} asked for, even in smaller type. Leave out about ${Math.round(100 - (100 * most) / info.pages)}% of the text and make it again with the same title.` : '',
        long.length ? `Too long for their platform: ${long.join(', ')}. Shorten them and make it again.` : count ? `All ${count} posts fit their platforms.` : '',
        days.fixed.length ? `These weekdays did not fit their dates and are put right in the file: ${days.fixed.slice(0, 3).join(', ')}${days.fixed.length > 3 ? ` and ${days.fixed.length - 3} more` : ''}.` : '',
        look.own ? '' : NO_COLORS,
        `${SHOWN} Now answer in two to four short sentences: what matters most in it, and the one thing you need from the user, if any.`,
        'For a small change give the same title and only "changes", not the whole text.',
        seen.picture ? (info.pages > 1 ? FIRST_PAGE : JUDGE) : '',
      ].filter(Boolean).join(' '),
      artifact,
      ...seen,
    };
  } finally {
    clean();
  }
}

const sizesFor = (value, otherwise) => {
  const names = { reel: 'story', reels: 'story', tiktok: 'story', stories: 'story', shorts: 'story', short: 'story', vertical: 'story', twitter: 'x', landscape: 'x', wide: 'x', feed: 'instagram', portrait: 'instagram', post: 'instagram', youtube: 'youtube_thumbnail', thumbnail: 'youtube_thumbnail', square_post: 'square', og: 'link_preview' };
  const asked = [...new Set(listOf(value).map((name) => names[name] ?? name).filter((name) => SIZES[name]))];
  return asked.length ? asked : [otherwise];
};

async function slidesFrom(input, what) {
  const slides = readSlides(input);
  if (!slides.length) throw new Error(`"${what}" is empty. Give a list such as [{"title": "The hook", "text": "One line under it"}].`);
  await fetchPictures(slides.map((slide) => slide.image));
  const missing = [];
  for (const slide of slides) {
    if (!slide.image) continue;
    const found = picture(slide.image);
    if (!found) missing.push(slide.image);
    slide.image = found;
  }
  return { slides: slides.filter((slide) => slide.title || slide.text || slide.image), missing };
}
const styleOf = (value) => (['bold', 'light', 'dark'].includes(value) ? value : 'bold');
const notes = (missing, small, name, look) => [
  missing.length ? `${NOT_FOUND}: ${[...new Set(missing)].join(', ')}.` : '',
  look?.own === false ? NO_COLORS : '',
  small.length ? `Too much text on ${name} ${small.join(', ')}, so it is small there. Cut it to about 30 words and make it again.` : '',
];

async function makePostImages(told, meta) {
  const { title, slides: input, sizes, style, separate, ...colors } = asBefore('posts', told, ['slides'], meta);
  // Right away, because a document on the same subject is often made at the same time.
  keepDrawings(jobOf(meta), readSlides(input));
  const look = await lookWith(colors);
  const { slides, missing } = await slidesFrom(input, 'slides');
  for (const slide of slides) if (/\.svg$/i.test(slide.image ?? '') && existsSync(slide.image)) slide.scene = sceneOf(readFileSync(slide.image, 'utf8'));
  const alone = yes(separate) && slides.length > 1;
  const name = called(title) || bare(slides[0].title) || 'Post';
  const drawn = [];
  const small = new Set();
  const cleans = [];
  let preview = '';
  let seen = {};
  try {
    for (const size of sizesFor(sizes, 'instagram')) {
      const { width, height } = SIZES[size];
      const { files, add } = fileList();
      const html = slidesPage({ slides, size: SIZES[size], look, style: styleOf(style), files: add, alone });
      // LinkedIn shows a PDF as a carousel to swipe through.
      const asPdf = size === 'linkedin' && slides.length > 1 && !alone;
      const { outputs, info, clean } = await render({ kind: 'images', pages: [{ html }], files, width, height, count: slides.length, pdf: asPdf, preview: !preview });
      cleans.push(clean);
      // Other sizes hold the same words in the same design, so the first one is enough to judge.
      if (!seen.picture) seen = seenIn(outputs);
      info.small?.forEach((n) => small.add(n));
      const pictures = outputs.filter((file) => /slide-\d+\.png$/.test(file));
      preview ||= outputs.find((file) => file.endsWith('preview.png'));
      pictures.forEach((from, i) => drawn.push({ from, name: slides.length > 1 ? `${size}-${String(i + 1).padStart(slides.length > 9 ? 2 : 1, '0')}.png` : `${size}.png`, type: 'png', width, height }));
      if (asPdf) drawn.push({ from: outputs.find((file) => file.endsWith('.pdf')), name: 'linkedin-carousel.pdf', type: 'pdf', pages: slides.length, width, height });
    }
    if (drawn.length === 1) delete drawn[0].name;
    const artifact = keep({ title: name, kind: 'images', drawn, preview, session: jobOf(meta) });
    return {
      text: [`Made ${drawn.filter((f) => f.type === 'png').length} image${drawn.length === 1 ? '' : 's'}${artifact.files.length > 1 ? ` in the folder "${path.basename(artifact.folder)}"` : `, "${artifact.files[0].name}"`}.`, ...notes(missing, [...small], 'slide', look), `${SHOWN} Now give the caption to post with it, ready to copy, and nothing else that is long.`, seen.picture ? JUDGE : ''].filter(Boolean).join(' '),
      artifact,
      ...seen,
    };
  } finally {
    cleans.forEach((clean) => clean());
  }
}

/** The length the user asked for, if any. */
function lengthOf(seconds) {
  const wanted = parseFloat(seconds);
  return wanted > 0 ? Math.min(LONGEST, Math.max(3, wanted)) : undefined;
}
function aboutLength(wanted, seconds, scenes) {
  if (!wanted) return '';
  if (seconds > wanted + 0.5) return `${scenes} scenes need at least ${seconds} seconds. For ${wanted}, make it again with fewer scenes or fewer words.`;
  return wanted / scenes > 8 ? 'Each scene stands for long. More scenes would keep people watching.' : '';
}

async function makeVideo({ title, scenes: input, seconds, size, style, music, ...colors }, meta) {
  const look = await lookWith(colors);
  const wanted = lengthOf(seconds);
  const { slides, missing } = await slidesFrom(input, 'scenes');
  const name = called(title) || bare(slides[0].title) || 'Video';
  const [format] = sizesFor(size, 'story');
  const { width, height } = SIZES[format];
  // Encoders want even numbers, and video that is wide goes out in the usual 1920 x 1080.
  const frame = format === 'x' || format === 'youtube_thumbnail' || format === 'link_preview' ? { width: 1920, height: 1080 } : { width, height };
  const { files, add } = fileList();
  const sound = music ? localPath(music) : '';
  if (music && (!sound || !existsSync(sound))) missing.push(music);
  const html = slidesPage({ slides, size: frame, look, style: styleOf(style), files: add, film: true });
  const { outputs, info, clean } = await render({ kind: 'film', pages: [{ html }], files, ...frame, count: slides.length, seconds: wanted, sound: sound && existsSync(sound) ? add(sound) : '', preview: true }, { seconds: 280 });
  try {
    const artifact = keep({ title: name, kind: 'video', drawn: [{ from: outputs.find((f) => f.endsWith('.mp4')), type: 'mp4', ...frame, seconds: info.seconds }], preview: outputs.find((f) => f.endsWith('preview.png')), session: jobOf(meta) });
    return {
      text: [`Made "${artifact.files[0].name}" (${info.seconds} seconds, ${frame.width}x${frame.height}${info.sound ? ', with sound' : ', no sound'}).`, aboutLength(wanted, info.seconds, slides.length), ...notes(missing, info.small ?? [], 'scene', look), info.soundProblem ?? '', `${SHOWN} Now give the caption to post with it, ready to copy.${info.sound || info.soundProblem ? '' : ' Say in one line that they can add a song in the app they post from.'}`].filter(Boolean).join(' '),
      artifact,
    };
  } finally {
    clean();
  }
}

/** The marker for the logo in a page: the picture itself takes its place in the saved file. */
const LOGO_MARK = /LOGO_DATA|(?<=\ssrc\s*=\s*["'])logo(?=["'])/g;
const INLINE_BYTES = 60_000;
const inside = (folder, file) => !path.relative(folder, file).startsWith('..') && !path.isAbsolute(path.relative(folder, file));

const LOGO_IN = 'The logo is in the page now, so the page is one file. Do not put it in again. Change the page with small edits from here on, and do not read it whole.';
const asData = (file, data) => {
  const ending = path.extname(file).slice(1).toLowerCase();
  return `data:image/${{ svg: 'svg+xml', jpg: 'jpeg' }[ending] ?? ending};base64,${data.toString('base64')}`;
};

/** Puts the brand's logo into a saved page, so that it also shows outside the app. `large`: only the app can make it small enough. */
function putLogoIn(from, page, logo) {
  if (page.search(LOGO_MARK) < 0 || !inside(here(), from)) return { page, said: '' };
  if (!logo || !existsSync(logo)) return { page, said: 'The brand has no saved logo, so write its name as text instead of the logo.' };
  const data = readFileSync(logo);
  if (data.length > INLINE_BYTES) return { page, said: '', large: logo };
  const next = page.replace(LOGO_MARK, () => asData(logo, data));
  writeFileSync(from, next);
  return { page: next, said: LOGO_IN };
}

/** `small`: what the app made of a large logo. Without it the logo goes next to the page. */
function putLargeLogoIn(from, logo, small) {
  const name = `brand-logo${path.extname(logo).toLowerCase()}`;
  if (!small) copyFileSync(logo, path.join(path.dirname(from), name));
  const value = small ? asData(small, readFileSync(small)) : name;
  writeFileSync(from, readFileSync(from, 'utf8').replace(LOGO_MARK, () => value));
  return small ? LOGO_IN : `The logo is next to the page as "${name}".`;
}

/** A drawing as SVG becomes a page of its own size. A small one is drawn twice as large, so it stays sharp. */
function pageOfSvg(svg, asked) {
  svg = svg.slice(svg.search(/<svg[\s>]/i));
  const [tag] = /^<svg[^>]*>/i.exec(svg) ?? [''];
  const side = (name) => parseFloat(new RegExp(`\\s${name}\\s*=\\s*["']?([\\d.]+)(?:px)?["'\\s>]`, 'i').exec(tag)?.[1]) || 0;
  const box = (/\sviewBox\s*=\s*["']([^"']+)/i.exec(tag)?.[1] ?? '').trim().split(/[\s,]+/).map(Number);
  const [w, h] = [side('width') || box[2] || 1200, side('height') || box[3] || 800];
  const width = Number(asked.width) || (Number(asked.height) ? (Number(asked.height) * w) / h : w < 1200 ? w * 2 : w);
  const own = tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/^<svg/i, `<svg width="100%" height="100%"${box.length === 4 ? '' : ` viewBox="0 0 ${w} ${h}"`}`);
  return { page: `<style>body{margin:0}body>svg{display:block;width:100vw;height:100vh}</style>${own}${svg.slice(tag.length)}`, width, height: Number(asked.height) || (width * h) / w };
}

const isWebPage = (page) => !/<section[^>]*\sclass\s*=\s*["']?(?:[^"'>]*\s)?page["'\s>]/i.test(page) && /<(a|form|button|nav)[\s>]/i.test(page);

async function makeDesign({ title, html, file, width, height, format, seconds }, meta) {
  let page = String(html ?? '');
  let base = here();
  let logoSaid = '';
  let large = '';
  let web = false;
  let from = '';
  const look = await knownLook();
  if (!page.trim() && file) {
    from = localPath(file);
    if (!from || !existsSync(from)) throw new Error(`File not found: ${file}`);
    ({ page, said: logoSaid, large } = putLogoIn(from, readFileSync(from, 'utf8'), look.logo));
    base = path.dirname(from);
    web = !/^(pdf|mp4)$/i.test(format ?? '') && isWebPage(page);
  }
  if (!page.trim()) throw new Error('"html" is missing.');
  page = page.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, ''); // Some models wrap the page like this, and it would show in the picture.
  if (/^\s*(<\?xml[^>]*>|<!doctype svg[^>]*>|<!--[\s\S]*?-->|\s)*<svg[\s>]/i.test(page)) ({ page, width, height } = pageOfSvg(page, { width, height }));
  page = drawDots(page);
  const clampTo = (v, otherwise) => Math.min(3840, Math.max(100, Math.round(Number(v)) || otherwise));
  const type = ['pdf', 'mp4'].includes(String(format).toLowerCase()) ? String(format).toLowerCase() : 'png';
  const [wide, tall] = type !== 'pdf' ? [1080, 1350] : paper() === 'Letter' ? [816, 1056] : [794, 1123];
  const size = { width: clampTo(width, web ? 1280 : wide), height: clampTo(height, tall) };
  if (type === 'mp4') for (const side of ['width', 'height']) size[side] -= size[side] % 2;
  const { files, add } = fileList();
  const missing = [];
  await fetchPictures([...page.matchAll(/(?:src|href)\s*=\s*["']?(https?:[^"'\s>]+)|url\(\s*["']?(https?:[^"')]+)/gi)].map((found) => found[1] ?? found[2]));
  const address = (value) => {
    if (/^(data:|#|\/studio\/)/i.test(value)) return value;
    if (/^(\/?logo|logo_data)$/i.test(value)) return look.logo ? add(look.logo) : '';
    const found = picture(/^https?:/i.test(value) || path.isAbsolute(value) || /^(~|file:)/i.test(value) ? value : path.join(base, decodeURI(value.replace(/%(?![0-9a-f]{2})/gi, '%25'))));
    if (!found) missing.push(value);
    return add(found);
  };
  page = page
    .replace(/(<(?:img|image|source)\b[^>]*?\s(?:src|(?:xlink:)?href)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi, (_, head, a, b, c) => `${head}"${address(a ?? b ?? c)}"`)
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (whole, _q, value) => (/^(data:|#)/i.test(value) ? whole : `url("${address(value)}")`));
  const head = web ? (/fonts\.googleapis/i.test(page) ? '<link rel="stylesheet" href="/studio/fonts.css">' : '') : `<link rel="stylesheet" href="/studio/base.css"><style>:root{--color:${look.color};--accent:${look.accent || look.color};--ink:#0a0a0a;--paper:#ffffff}body{font-family:var(--body)}section.page{position:relative;width:${size.width}px;height:${size.height}px;overflow:hidden}${look.headline === 'sans' ? ':root{--head:var(--body)}' : ''}h1,h2{font-family:var(--head);font-weight:${look.headline === 'sans' ? 800 : 400}}</style>`;
  page = /<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, (tag) => `${tag}<meta charset="utf-8">${head}`) : `<!doctype html><html><head><meta charset="utf-8">${head}</head><body>${page}</body></html>`;
  const { outputs, info, clean } = await render({ kind: 'design', pages: [{ html: page, own: true }], files, ...size, format: type, web, ...(large ? { logo: large } : {}), seconds: Math.min(30, Math.max(1, Number(seconds) || 8)), preview: true }, { seconds: 290 });
  try {
    if (large) logoSaid = putLargeLogoIn(from, large, outputs.find((f) => path.basename(f) === 'logo.png'));
    const results = outputs.filter((f) => !/^(preview|logo)\.png$/.test(path.basename(f)) && !f.endsWith(LOOK));
    const more = type === 'pdf' ? { pages: info.pages } : type === 'mp4' ? { ...size, seconds: info.seconds } : size;
    const drawn = results.map((from, i) => ({ from, name: web ? path.basename(from) : results.length > 1 ? `${i + 1}.${type}` : undefined, type, ...(web ? {} : more) }));
    if (drawn.length === 1) delete drawn[0].name;
    const artifact = keep({ title: called(title) || 'Design', kind: web || type === 'pdf' ? 'document' : type === 'mp4' ? 'video' : 'images', drawn, preview: outputs.find((f) => f.endsWith('preview.png')), session: jobOf(meta), page: web ? from : '' });
    return {
      text: web ? aboutPage(artifact, missing, info.found ?? [], logoSaid) : [`Made ${artifact.files.map((f) => `"${f.name}"`).join(', ')}${type === 'png' ? ` (${size.width}x${size.height})` : ''}.`, logoSaid, ...notes(missing, [], ''), info.cut ? `Something is ${info.cut} px wider or taller than the canvas and is cut off. Fix it and make it again.` : '', info.gap ? `Page ${info.gap.page} is empty over ${info.gap.percent}% of its height. Fill the page: larger type, a drawing, or more air between the parts. Then make it again.` : '', SHOWN, type === 'png' ? JUDGE : ''].filter(Boolean).join(' '),
      artifact,
      ...seenIn(outputs),
    };
  } finally {
    clean();
  }
}

const aboutPage = ({ files: [page] }, missing, found, logoSaid) =>
  [
    `Drew the page as on a computer and as on a phone. The picture with this answer shows both, a long page in columns from left to right.`,
    logoSaid,
    missing.length ? `Pictures that could not be opened: ${[...new Set(missing)].join(', ')}.` : '',
    found.length ? `Fix this in the file: ${found.join('. ')}.` : 'Checked and fine: links, forms, labels, contrast, pictures and the width on a phone.',
    `The user has "${page.name}" now, as a card under your answer. That picture is only for you.`,
    `This check is complete, so run no other program on the page. Look at the picture once, as the owner of the brand would: is the first screen strong, does every part look finished, is anything cut, empty or cramped?${found.length ? ' After your changes call this again with the same title and file.' : ' Change it with small edits only if something is really off.'}`,
  ].filter(Boolean).join(' ');

async function brandLook({ color, accent, logo, website, headline }) {
  const patch = {};
  const said = [];
  if (website) {
    const found = await lookFromSite(website);
    Object.assign(patch, found.look);
    said.push(found.words);
  }
  for (const [key, value] of [['color', color], ['accent', accent]]) {
    if (value) patch[key] = hexOf(value);
  }
  if (logo) {
    const file = picture(logo);
    if (!file) throw new Error(`Logo not found: ${logo}. It must be a picture on this computer.`);
    if (!/\.svg$/i.test(file) && !pictureSize(readFileSync(file)) && !/\.(webp|gif|avif)$/i.test(file)) throw new Error('The logo could not be read. Use a PNG, JPG or SVG.');
    patch.logo = file;
  }
  if (headline) patch.headline = /sans/i.test(headline) ? 'sans' : 'serif';
  if (!Object.keys(patch).length) {
    const look = await knownLook();
    return `${said.join(' ')} The look now: main color ${look.color}, second color ${look.accent || 'none'}, logo ${look.logo || 'none'}, ${look.headline === 'sans' ? 'sans serif' : 'serif'} headlines${look.own ? '' : ' (Brandy’s own colors, because the user has set none)'}.`.trim();
  }
  const { brand, look } = saveLook(patch);
  return `${said.join(' ')} Saved for ${brand || 'this user'}: main color ${look.color ?? 'not set'}, second color ${look.accent ?? 'none'}, logo ${look.logo ? path.basename(look.logo) : 'none'}, ${look.headline === 'sans' ? 'sans serif' : 'serif'} headlines. New files use it. Ask the user if it looks right.`.trim();
}

const S = (description, extra) => ({ type: 'string', description, ...extra });
const PICTURE_ARG = 'A picture: file or web address';
const DRAW = `${PICTURE_ARG}. If the user wants pictures and has none, first draw them all in one go with your own write tool as .svg files: viewBox 0 0 1080 1350, a <rect> over all of it in one of the brand's colors, one bold scene from y=590 down to the bottom, no text. The words stand above it`;
const slideList = (what, image = PICTURE_ARG) => ({
  type: 'array',
  description: what,
  items: {
    type: 'object',
    properties: { title: { type: 'string' }, text: { type: 'string' }, image: { type: 'string', description: image } },
    required: ['title'],
  },
});
const COLOR = S('Main color of this file, only when the user names a color');
const FITTING = S('Main color of this file, such as #2f5d50. The brand has no colors yet, so pick one that fits what it sells, or what the user names');
const ACCENT = S('Second color, to go with color');
/** A brand without a look must not end up with ours, so the model is asked for a color then. */
export const forThisBrand = (item) => (item.inputSchema.properties.color !== COLOR || readLook().own || (readLook().website && !tried.has(readLook().website)) ? item : { ...item, inputSchema: { ...item.inputSchema, properties: { ...item.inputSchema.properties, color: FITTING } } });
const STYLE = S('bold (default), light or dark', { enum: ['bold', 'light', 'dark'] });
const HOW = 'The words decide the design: a title such as "73%" makes a big number, "- " lines a checklist, "1. " lines steps, "Name: 40%" lines a chart, "Before: ..." and "After: ..." a comparison, a title in quotation marks a quote, "Source: ..." small print.';
const tool = (name, title, description, properties, required, run) => ({
  name,
  title,
  description,
  inputSchema: { type: 'object', properties, required },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  run,
});

export const STUDIO_TOOLS = [
  tool('make_document', 'Make a document', 'Make a designed PDF, Word or Excel file and show it in the chat. Use it for every plan, report, guide, calendar, proposal or article, also when the user did not ask for a file. Write the full text here once, not in the chat. A short text or a small table belongs in the chat.', { title: S('Short title, also the file name'), content: S('The full text in Markdown: # title, one-line summary, ## sections, tables, lists, "- [ ]" tasks. A ```chart block with "Name: 40" lines draws a bar chart. A line "data: C:\\path\\file.csv" puts all rows of that file there as a table'), format: S('pdf (default), word, both, or excel: one sheet per table, dates as 2027-01-31', { enum: ['pdf', 'word', 'both', 'excel'] }), changes: { type: 'array', items: { type: 'object', properties: { old: { type: 'string' }, new: { type: 'string' } } }, description: 'Instead of content: the exact old words and the new ones, to change a document you made here with this title' }, pages: { type: 'number', description: 'Most pages, only if the user names a length' }, file: S('Instead of content: a saved Markdown file'), color: COLOR, accent: ACCENT }, ['title'], makeDocument),
  tool('make_post_images', 'Make post images', `Make finished images for social media in the brand's colors: one slide is a post, more are a carousel. ${HOW}`, { title: S('Short name for the files'), slides: slideList('First slide: the hook. Then one idea per slide, up to 30 words. Last slide: what to do next, with the web address or handle as its last line', DRAW), sizes: { type: 'array', items: { type: 'string', enum: Object.keys(SIZES) }, description: 'instagram if the user names none' }, separate: { type: 'boolean', description: 'true: each slide is a post of its own, for several posts in one call' }, style: STYLE, color: COLOR, accent: ACCENT }, ['title'], makePostImages),
  tool('make_video', 'Make a video', `Make an animated MP4 with moving text, charts and pictures. No filmed or AI-made footage. ${HOW}`, { title: S('Short name for the file'), scenes: slideList('First: the hook in under 8 words. Then one short idea each, under 15 words. Last: what to do next. A picture with an empty title fills the screen. Three scenes for 10 seconds, five to eight for 30'), seconds: { type: 'number', description: 'Length, up to 60, when the user names one' }, size: S('story (default, 9:16 for reels, TikTok and Shorts), instagram (4:5), square, or x (16:9)', { enum: ['story', 'instagram', 'square', 'x'] }), style: STYLE, music: S('Sound file on this computer that the user may use, optional'), color: COLOR, accent: ACCENT }, ['title', 'scenes'], makeVideo),
  tool('make_design', 'Make your own design', 'Turn your own HTML or SVG into PNG, PDF or MP4 when no other make tool fits. A saved web page is also checked and drawn as on a phone. No scripts. Available: var(--color), var(--accent), fonts Gloock and Figtree, <img src="logo">. Each <section class="page"> is its own page or image. CSS animations are recorded for mp4. Chart with dots on two axes: <dots>, see the make-posts skill.', { title: S('Short name for the file'), html: S('The page'), file: S('Instead of html: a saved .html or .svg. src="LOGO_DATA" in it becomes the logo'), width: { type: 'number' }, height: { type: 'number' }, format: S('png (default), pdf or mp4', { enum: ['png', 'pdf', 'mp4'] }), seconds: { type: 'number', description: 'Length of an mp4, up to 30' } }, ['title'], makeDesign),
  tool('brand_look', 'Set the brand look', 'Set the colors and logo that all files use, from what the user says or from their website.', { website: S('Reads colors and logo from this site'), color: S('Main color, such as #7157ff'), accent: S('Second color'), logo: S('Logo file on this computer'), headline: S('Headline font', { enum: ['serif', 'sans'] }) }, [], brandLook),
];
