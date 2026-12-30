// Turns plain slides ({ title, text, image }) into designed ones. What a slide holds decides how it
// looks, so a small model only has to write words.
import { mix, textOn, tones } from './look.js';

export const esc = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Text with the few marks that models use anyway. */
const rich = (text) =>
  esc(text)
    .replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1')
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => `<b>${a ?? b}</b>`)
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,!?:;]|$)/g, '$1<b>$2</b>')
    .replace(/`([^`]+)`/g, '$1');
export const bare = (text) => String(text ?? '').replace(/[*_`#]+/g, '').trim();
const clean = (text) => String(text ?? '').replace(/\\n/g, '\n').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\s*[—–]\s+/g, ', ').trim();

export const SIZES = {
  instagram: { width: 1080, height: 1350, words: 'Instagram and Facebook feed' },
  story: { width: 1080, height: 1920, words: 'stories, reels and TikTok' },
  square: { width: 1080, height: 1080, words: 'square, fits everywhere' },
  linkedin: { width: 1080, height: 1350, words: 'LinkedIn' },
  x: { width: 1600, height: 900, words: 'X' },
  facebook: { width: 1080, height: 1350, words: 'Facebook feed' },
  threads: { width: 1080, height: 1350, words: 'Threads' },
  pinterest: { width: 1000, height: 1500, words: 'Pinterest' },
  youtube_thumbnail: { width: 1280, height: 720, words: 'YouTube thumbnail' },
  link_preview: { width: 1200, height: 630, words: 'link preview' },
};

const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);
const BULLET = /^\s*(?:[-*•‣▪✓✔☑✅→]|\d{1,2}[.)])\s+/;
const NUMBERED = /^\s*\d{1,2}[.)]\s+/;
const PAIRS = [['before', 'after'], ["don't", 'do'], ['dont', 'do'], ['do', "don't"], ['myth', 'fact'], ['old way', 'new way'], ['old', 'new'], ['without', 'with'], ['wrong', 'right'], ['bad', 'good'], ['bad', 'better'], ['weak', 'strong'], ['them', 'us'], ['instead of', 'try'], ['seo', 'aeo'], ['then', 'now'], ['problem', 'solution'], ['problem', 'fix']];
const STAT = /^(only |just |up to |over |under |less than |fewer than |more than |almost |about |nearly |around )?([~<>+-]?\s?[$€£¥₹]?\d[\d.,]*\s?(?:%|x|k|m|bn|b|\+|h|hrs?|days?|min|minutes|hours|weeks|years|in \d+|out of \d+|of \d+|\/\s?\d+)?\+?)$/i;

const CHART_ROW = /^[^:]{1,60}:\s*[$€£]?\d[\d.,]*\s*(%|x|k|m)?$/i;
const isChartRow = (line) => CHART_ROW.test(bare(line.replace(BULLET, '')));
const NOTE = /^\W*(?:(?:sources?|note|data)\s*:|based on\b).{3,}/i;

/** Where a number comes from is small print, and so is a line next to the rows of a chart. */
function takeNote(text) {
  const all = lines(text);
  const chart = all.filter(isChartRow).length;
  const others = all.filter((line) => !isChartRow(line));
  const small = chart > 1 && others.length <= 2 && !others.some((line) => BULLET.test(line)) ? isChartRow : (line, i) => !i || !NOTE.test(line);
  return { text: all.filter((line, i) => small(line, i)).join('\n'), note: all.filter((line, i) => !small(line, i)).join(' ') };
}

/** Models send slides as objects, as strings, or the whole list as one JSON string. */
export function readSlides(input) {
  let list = input;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      list = list.split(/\n\s*(?:---+|===+)\s*\n|\n{3,}/);
    }
  }
  if (list && !Array.isArray(list)) list = list.slides ?? list.scenes ?? [list];
  return (list ?? [])
    .map((item) => {
      if (typeof item === 'string') {
        const [title, ...rest] = clean(item).split('\n');
        return { title: title.replace(/^#+\s*/, '').replace(/^(?:slide|scene)\s*\d+\s*[:.-]\s*/i, ''), ...takeNote(rest.join('\n')) };
      }
      const first = (...keys) => keys.map((key) => item?.[key]).find((v) => v !== undefined && v !== null && v !== '');
      const text = first('text', 'body', 'content', 'subtitle', 'description', 'bullets', 'points');
      return {
        title: clean(first('title', 'headline', 'heading', 'hook')).replace(/^#+\s*/, '').replace(/^(?:slide|scene)\s*\d+\s*[:.-]\s*/i, ''),
        ...takeNote(Array.isArray(text) ? text.map((line) => `- ${clean(line)}`).join('\n') : clean(text)),
        image: clean(first('image', 'photo', 'picture')),
      };
    })
    .filter((slide) => slide.title || slide.text || slide.image);
}

const labelled = (line) => /^\**([^:*]{1,40}?)\**\s*:\s*\**\s*(.+)$/.exec(line.replace(BULLET, ''));

const DRAWING = /\.(svg|png|gif)$/i;

/** A drawing that is taller than wide is a scene for the whole post, with room for the words at its top. Gives its background and its shape. */
export function sceneOf(svg) {
  const [tag = ''] = /<svg[^>]*>/i.exec(svg) ?? [];
  const [, , width, height] = (/viewBox\s*=\s*["']([^"']+)/i.exec(tag)?.[1] ?? '').trim().split(/[\s,]+/).map(Number);
  if (!(height > width * 1.1)) return;
  const ground = /<rect\b[^>]*>/i.exec(svg)?.[0] ?? '';
  const wide = /\bwidth\s*=\s*["']?\s*([\d.]+)(%?)/i.exec(ground);
  // A white label is not the background, so only a rectangle over the whole width counts.
  if (!wide || Number(wide[1]) < (wide[2] ? 100 : width)) return;
  const back = /\bfill\s*[=:]\s*["']?\s*(#[\da-f]{3,6}|white|black)\b/i.exec(ground)?.[1] ?? '';
  const named = { white: '#ffffff', black: '#000000' }[back.toLowerCase()];
  const color = named ?? (/^#[\da-f]{3}$/i.test(back) ? back.replace(/[\da-f]/gi, '$&$&') : back);
  return color.length === 7 ? { color, ratio: width / height } : undefined;
}

/** What kind of slide the words make. */
export function kindOf(slide, index, count) {
  const { title, text, image } = slide;
  const rows = lines(text);
  if (image && !title && !text) return 'photo';
  if (count > 1 && index === 0) return 'cover';
  if (count === 1 && image) return 'cover';
  if (rows.length > 1 && rows.every(isChartRow)) return 'chart';
  const pair = rows.length === 2 && rows.map(labelled);
  if (pair && pair[0] && pair[1]) {
    const names = pair.map(([, name]) => name.toLowerCase().replace(/’/g, "'").trim());
    if (PAIRS.some(([a, b]) => names[0] === a && names[1] === b) || count > 1) return 'compare';
  }
  if (STAT.test(bare(title))) return 'stat';
  if (rows.filter((line) => BULLET.test(line)).length >= 2) return 'list';
  if (/^["“”«]/.test(title) || (!title && /^["“«]/.test(text))) return 'quote';
  if (image) return 'image';
  if (count > 2 && index === count - 1) return 'cta';
  if (count === 1) return 'cover';
  return 'text';
}

const ARROW = '<svg viewBox="0 0 50 30"><path d="M3 15h42M32 3l13 12-13 12" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TICK = '<svg data-in="pop" viewBox="0 0 50 40"><path d="M6 21l13 13L45 6" fill="none" stroke="var(--hi)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The same stroke runs through all slides, so swiping follows it. */
function ribbon(index, count, width, height, loud) {
  const unit = Math.min(width, height * 0.8) / 100;
  // Where the stroke crosses from one slide to the next. It stays below the words.
  const base = height / width > 1.6 ? 0.9 : 0.905;
  const cross = (i) => {
    if (i <= 0) return 1.02;
    if (i >= count) return base - 0.1;
    return base + (i % 2 ? -0.035 : 0.025);
  };
  const y0 = cross(index) * height;
  const y1 = cross(index + 1) * height;
  const slope = height * 0.03;
  // It runs on past both edges, so that no corner of its end shows.
  const more = unit * 8;
  const end = `${width * 0.62} ${y1 + slope} ${width} ${y1} L${width + more} ${y1 - (slope * more) / (width * 0.38)}`;
  const path =
    index === 0
      ? `M${-unit * 14} ${y0 + unit * 12} C${width * 0.36} ${y0 + unit * 6} ${end}`
      : `M${-more} ${y0 + (slope * more) / (width * 0.34)} L0 ${y0} C${width * 0.34} ${y0 - slope} ${end}`;
  return `<svg class="ribbon" data-in="draw" viewBox="0 0 ${width} ${height}"><path d="${path}" stroke-width="${unit * (loud ? 11 : 9)}" stroke-linecap="butt"/></svg>`;
}

const heading = (tag, text) => `<${tag} data-in="words">${rich(text)}</${tag}>`;
const paragraph = (text) =>
  lines(text)
    .map((line) => `<p data-in="up">${rich(line.replace(BULLET, ''))}</p>`)
    .join('');

function rowsOf(text) {
  const all = lines(text);
  const intro = all.findIndex((line) => BULLET.test(line)) > 0 ? all.slice(0, all.findIndex((line) => BULLET.test(line))) : [];
  const items = all.slice(intro.length);
  const numbered = items.every((line) => NUMBERED.test(line));
  return `${intro.map((line) => `<p data-in="up">${rich(line)}</p>`).join('')}<ul class="rows">${items
    .map((line, i) => {
      const words = line.replace(BULLET, '');
      const named = labelled(words);
      const inner = named && !/^\*\*/.test(words) ? `<b>${rich(named[1])}</b>: ${rich(named[2])}` : rich(words);
      return `<li>${numbered ? `<i data-in="pop">${i + 1}</i>` : TICK}<span data-in="up">${inner}</span></li>`;
    })
    .join('')}</ul>`;
}

function chart(text) {
  const rows = lines(text).map((line) => {
    const [, name, value] = /^(.*?):\s*(\S.*)$/.exec(bare(line.replace(BULLET, '')));
    return { name, value, size: Number(value.replace(/[^\d.]/g, '')) };
  });
  const max = value100(rows) ? 100 : Math.max(...rows.map((row) => row.size), 1);
  const top = Math.max(...rows.map((row) => row.size));
  return `<div class="bars">${rows
    .map(({ name, value, size }) => `<div class="bar${size === top ? '' : ' rest'}"><span data-in="up"><span>${esc(name)}</span><span>${esc(value)}</span></span><u data-in="grow" style="width:${Math.max(2, (100 * size) / max).toFixed(1)}%"></u></div>`)
    .join('')}</div>`;
}
/** Percentages that nearly fill the scale are drawn out of 100, small ones against the largest. */
const value100 = (rows) => rows.every((row) => /%/.test(row.value)) && Math.max(...rows.map((row) => row.size)) > 60 && Math.max(...rows.map((row) => row.size)) <= 100;

/** "2. Do this" and "Tip 2: do this" get their number in a circle. */
function numbered(title, count) {
  const number = count > 1 && /^\s*(?:(?:step|tip|mistake|rule|no\.?|#)\s*)?(\d{1,2})[.):\s-]+\s*(?=\D)/i.exec(title);
  if (!number) return heading('h2', title);
  return `<div class="num" data-in="pop">${number[1]}</div>${heading('h2', title.slice(number[0].length))}`;
}

/** A short last line with an address or a handle is what people should do. */
function takeAct(all) {
  const last = all.at(-1) ?? '';
  const act = last.length < 60 && (/(^|\s)(@\w|https?:|www\.|[\w-]+\.(com|co|io|org|net|ai|app|shop|uk|de)\b)/i.test(last) || /^[\w-]+(\.[a-z][\w-]*)+(\/\S*)?$/i.test(last));
  return act ? { rest: all.slice(0, -1), act: bare(last).replace(/^https?:\/\/(www\.)?/, '') } : { rest: all, act: '' };
}
const pill = (act) => (act ? `<div class="pill" data-in="pop">${esc(act)}</div>` : '');

function inner(kind, slide, context) {
  const { title, text, image } = slide;
  const { look, count, files } = context;
  const note = slide.note ? `<p class="note" data-in="up">${rich(slide.note)}</p>` : '';
  const wrap = (a, b, end = '') => `<div class="a">${a}</div>${b || note ? `<div class="b">${b}${note}${end}</div>` : ''}`;
  switch (kind) {
    case 'cover': {
      const { rest, act } = count === 1 && title ? takeAct(lines(text)) : { rest: lines(text), act: '' };
      return heading('h1', title || text) + (title ? paragraph(rest.join('\n')).replace(/<p /g, '<p class="lead" ') : '') + note + (DRAWING.test(image ?? '') ? '' : pill(act));
    }
    case 'cta': {
      const { rest, act } = takeAct(lines(text));
      return heading('h1', title) + paragraph(rest.join('\n')) + note + pill(act || look.website);
    }
    case 'stat': {
      const [, before = '', number] = STAT.exec(bare(title));
      const { rest, act } = count === 1 ? takeAct(lines(text)) : { rest: lines(text), act: '' };
      return wrap(`${before && heading('h2', before.trim())}<div class="big" data-in="count">${esc(number)}</div>`, rest.map((line, i) => (i ? `<p data-in="up">${rich(line)}</p>` : heading('h2', line))).join(''), pill(act));
    }
    case 'quote': {
      const all = lines(`${title}\n${text}`);
      const by = all.length > 1 ? all.pop() : '';
      return `<div class="q" data-in="pop">“</div>${heading('h2', all.join(' ').replace(/^["“”«]+|["“”»]+$/g, ''))}${by ? `<div class="by" data-in="up">${rich(by.replace(/^[-—–~]\s*/, ''))}</div>` : ''}${note}`;
    }
    case 'list':
      return wrap(heading('h2', title), rowsOf(text));
    case 'chart':
      return wrap(heading('h2', title), chart(text));
    case 'compare': {
      const [a, b] = lines(text).map(labelled);
      const flip = /^do$/i.test(a[1]);
      const box = ([, name, words], win) => `<div class="${win ? 'win' : ''}" data-in="up"><small>${esc(bare(name))}</small><p>${rich(words)}</p></div>`;
      return wrap(heading('h2', title), `<div class="vs">${box(a, flip)}${box(b, !flip)}</div>`);
    }
    case 'image':
      return wrap(`${numbered(title, count)}${text ? paragraph(text) : ''}`, `<img class="pic" data-in="zoom" src="${files(image)}" alt="">`);
    default:
      return wrap(numbered(title || text, count), title ? paragraph(text) : '');
  }
}

/** Which background each slide gets. Covers and endings are loud, the middle is calm with a beat. */
function toneOf(kind, index, style) {
  if (style === 'dark') return kind === 'cta' || kind === 'stat' ? 'color' : 'ink';
  if (style === 'light') return kind === 'cta' ? 'color' : 'paper';
  if (kind === 'cover' || kind === 'cta') return 'color';
  if (kind === 'stat' || kind === 'quote') return 'ink';
  return index % 5 === 4 ? 'ink' : 'paper';
}

/** Where you are in a carousel. Stories move on by themselves, so there is nothing to swipe. */
const placeOf = (index, count, shape) =>
  index === 0 && !shape.startsWith('tall') ? `<span class="swipe">Swipe ${ARROW}</span>` : `<span class="count">${index + 1}/${count}</span>`;

/** The picture itself, with a soft copy behind it that shows when its shape does not fit. */
const wholePicture = (address) => `<section class="s s-photo"><img class="photo back" data-in="zoom" src="${address}" alt=""><img class="photo" data-in="zoom" src="${address}" alt=""></section>`;

/**
 * The page that holds all slides of one size.
 * `files` turns the path of a picture into the address the page can load it from.
 */
export function slidesPage({ slides, size, look, style = 'bold', files, film = false, alone = false }) {
  const { width, height } = size;
  const ratio = width / height;
  const unit = Math.min(width, height * 0.8) / 100;
  const all = tones(look.color, look.accent);
  // Posts of their own on one page: each is the first and only slide of its kind.
  const count = alone ? 1 : slides.length;
  const logo = look.logo ? files(look.logo) : '';
  const shape = ratio > 1.3 ? 'wide' : ratio < 0.65 ? 'tall narrow' : 'narrowish';
  const body = slides
    .map((slide, place) => {
      const index = alone ? 0 : place;
      const kind = kindOf(slide, index, count);
      if (kind === 'photo') return wholePicture(files(slide.image));
      const tone = all[alone && style === 'bold' ? ['color', 'paper', 'second'][place % 3] : toneOf(kind, index, style)];
      // A photo fills the slide with the words on it. A drawing or a screenshot keeps its own room above them.
      const art = kind === 'cover' && DRAWING.test(slide.image ?? '');
      const photo = kind === 'cover' && slide.image && !art;
      const scene = art && !film && slide.scene;
      const on = scene && textOn(scene.color);
      // The words get at least two fifths of the post, also where it is lower than the drawing.
      const tall = scene && Math.min(width / scene.ratio, height);
      const free = scene && ratio <= 1.3 ? Math.round((width - tall * scene.ratio) / 2) : 0;
      const t = scene ? { ...tone, bg: scene.color, fg: on, mut: mix(on, scene.color, 0.12) } : photo ? { ...tone, bg: '#0a0a0a', fg: '#ffffff', mut: '#e6e6e6' } : tone;
      const vars = `--bg:${t.bg};--fg:${t.fg};--hi:${t.hi};--onhi:${t.onhi};--pill:${t.pill};--onpill:${t.onpill};--rib:${t.rib};--mut:${t.mut};--card:${t.card};--bar:${t.bar}${scene ? `;--scene:${Math.round(tall)}px` : ''}`;
      const who = logo || look.name ? `<span class="who">${logo ? `<img class="logo" src="${logo}" alt="">${look.name ? `<b>${esc(look.name)}</b>` : ''}` : esc(look.name)}</span>` : '<span></span>';
      const middle = ['cover', 'cta', 'quote'].includes(kind) ? '' : ' split';
      return `<section class="s s-${kind}${middle}${photo ? ' has-photo' : scene ? ' has-scene' : art ? ' has-art' : ''}" style="${vars}">${
        art ? `${free > 0 ? `<div class="sides" style="border:0 solid transparent;border-width:0 ${free + 1}px;border-image:url('${files(slide.image)}') 0 1% stretch"></div>` : ''}<img class="${scene ? 'scene' : 'art'}" data-in="zoom" src="${files(slide.image)}" alt="">` : photo ? `<img class="photo" data-in="zoom" src="${files(slide.image)}" alt=""><div class="shade" data-in="still"></div>` : ribbon(index, count, width, height, film || kind === 'cover' || kind === 'cta')
      }<div class="top"${photo ? ' data-in="still"' : ''}>${who}${art ? `<span>${esc(takeAct(lines(slide.text)).act || (count === 1 ? bare(look.website ?? '').replace(/^https?:\/\/(www\.)?|\/$/g, '') : ''))}</span>` : count > 1 && !film ? placeOf(index, count, shape) : ''}</div><div class="in">${inner(kind, slide, { files, look, count })}</div></section>`;
    })
    .join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/studio/base.css"><link rel="stylesheet" href="/studio/slides.css"><style>@page{size:${width}px ${height}px;margin:0}:root{--w:${width}px;--h:${height}px;--u:${unit}px}</style></head><body class="${shape} ${look.headline}">${body}<script src="/studio/page.js"></script></body></html>`;
}
