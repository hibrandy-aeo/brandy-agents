// The PDF version of a document: the same tokens as the Word file, as a designed page.
import { marked } from '../../vendor/marked/marked.esm.js';
import { contrast, mix, textOn, tones } from './look.js';
import { chartRows, columnWidths, isNumber, withoutTags } from './markdown.js';
import { esc } from './slides.js';

const safeLink = (href) => (/^(https?:|mailto:|tel:|#)/i.test(href ?? '') ? esc(href) : '');

function renderer(files) {
  const r = new marked.Renderer();
  // Text can hold what a website said, so nothing in it is taken as HTML.
  r.html = ({ text, block }) => {
    const words = esc(withoutTags(text)).replace(/\n/g, block ? ' ' : '<br>');
    return block && words.trim() ? `<p>${words}</p>` : words;
  };
  r.link = function ({ href, tokens }) {
    const words = this.parser.parseInline(tokens);
    const to = safeLink(href);
    return to ? `<a href="${to}">${words}</a>` : words;
  };
  r.image = ({ href, text }) => {
    const src = files(href);
    return src ? `<img src="${src}" alt="${esc(text)}">` : '';
  };
  r.code = ({ text, lang }) => {
    const rows = /^chart/i.test(lang ?? '') && chartRows(text);
    if (!rows) return `<pre><code>${esc(text)}</code></pre>`;
    const max = Math.max(...rows.map((row) => row.size), 1);
    return `<div class="bars">${rows.map(({ name, value, size }) => `<div${size === max ? ' class="top"' : ''}><span>${esc(name)}</span><u><i style="width:${Math.max(1, (100 * size) / max).toFixed(1)}%"></i></u><span class="n">${esc(value)}</span></div>`).join('')}</div>`;
  };
  r.listitem = function (item) {
    const tokens = item.tokens.filter((token) => token.type !== 'checkbox');
    const inner = this.parser.parse(tokens, !!item.loose).replace(/<input[^>]*>\s*/g, '');
    return `<li${item.task ? ` class="task${item.checked ? ' done' : ''}"` : ''}>${inner}</li>`;
  };
  r.table = function ({ header, rows }) {
    const number = header.map((_, i) => rows.length > 0 && rows.every((row) => !row[i]?.text.trim() || isNumber(row[i].text)));
    const cell = (tag, c, i) => `<${tag}${number[i] ? ' class="n"' : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`;
    const columns = columnWidths({ header, rows }, 104).map((width) => `<col style="width:${(100 * width).toFixed(2)}%">`).join('');
    // A short table stays on one page.
    const facts = header.length === 2 && rows.length > 1 && rows.length < 5 && !header.some((c) => c.text.trim()) && rows.every((row) => row[1].text.length < 70);
    return `<table${rows.length < 9 ? ` class="short${facts ? ' facts' : ''}"` : ''}><colgroup>${columns}</colgroup>${header.some((c) => c.text.trim()) ? `<thead><tr>${header.map((c, i) => cell('th', c, i)).join('')}</tr></thead>` : ''}<tbody>${rows.map((row) => `<tr>${row.map((c, i) => cell('td', c, i)).join('')}</tr>`).join('')}</tbody></table>`;
  };
  return r;
}

const isPicture = (token) => token?.type === 'paragraph' && token.tokens?.length === 1 && token.tokens[0].type === 'image';

/** Markdown joins a picture and the words right above or below it to one paragraph. Here each stands for itself. */
function splitPictures(tokens, one) {
  const isGap = (part) => part && (part.type === 'br' || !part.raw.trim());
  const alone = (image) => ({ type: 'paragraph', raw: image.raw, text: image.raw, tokens: [image] });
  return tokens.flatMap((token) => {
    if (token.type !== 'paragraph' || !token.tokens?.some(({ type }) => type === 'image')) return [token];
    const rest = [...token.tokens];
    const before = [];
    const after = [];
    while (rest.length && (rest[0].type === 'image' || isGap(rest[0]))) before.push(rest.shift());
    while (rest.length && (rest.at(-1).type === 'image' || isGap(rest.at(-1)))) after.unshift(rest.pop());
    // A page to hand out has no room for a picture in the middle of a sentence.
    if (one) for (let i = rest.length - 1; i >= 0; i--) if (rest[i].type === 'image') after.unshift(...rest.splice(i, 1));
    const pictures = (list) => list.filter(({ type }) => type === 'image').map(alone);
    const raw = rest.map((part) => part.raw).join('').trim();
    return [...pictures(before), ...(raw ? [{ ...token, raw, text: raw, tokens: rest }] : []), ...pictures(after)];
  });
}

const PLAIN = new Set(['heading', 'paragraph', 'list', 'text']);

/**
 * A section with a picture right under its heading gets it beside its words, and a short last
 * section that says where to go gets the color of the brand.
 */
function sections(tokens, website, one) {
  const groups = [[]];
  for (const token of splitPictures(tokens, one)) {
    if (token.type === 'heading' && token.depth === 2) groups.push([]);
    groups.at(-1).push(token);
  }
  const host = String(website ?? '').replace(/^https?:\/\/(www\.)?|\/$/g, '');
  return groups.filter((group) => group.length).map((group, i, all) => {
    const pictures = group.filter(isPicture);
    // On one page a picture may also stand under its words.
    const picture = group.length > 2 && group[0].type === 'heading' && (isPicture(group[1]) ? group[1] : one && pictures.length === 1 ? pictures[0] : undefined);
    const own = picture ? group.filter((token) => token !== picture) : group;
    const words = own.map((token) => token.raw).join('');
    const isShort = own.length > 1 && own[0].type === 'heading' && words.length < 420 && own.every(({ type }) => PLAIN.has(type));
    const leads = (host && words.includes(host)) || /\S@\S+\.\w|https?:/.test(words);
    const isLast = isShort && i === all.length - 1 && i > (one ? 1 : 0);
    if (isLast && (one || (leads && !picture))) return { kind: 'act', tokens: own, picture };
    if (picture) return { kind: 'side', tokens: own, picture };
    return { kind: one && isShort ? 'tile' : '', tokens: own };
  });
}

/** The first picture of a page to hand out stands large beside its title, two more stand in a row. */
function withHero(parts) {
  // A picture before the first heading belongs to the title.
  const loose = parts[0]?.tokens[0]?.type !== 'heading' && parts[0]?.tokens.find(isPicture);
  const at = loose ? 0 : parts.findIndex(({ kind }) => kind === 'side');
  if (at < 0) return { rest: parts };
  const rest = (loose
    ? parts.map((part, i) => (i ? part : { ...part, tokens: part.tokens.filter((token) => token !== loose) }))
    : parts.map((part, i) => (i === at ? { ...part, kind: 'lead', picture: undefined } : part))
  ).filter(({ tokens }) => tokens.some(({ type }) => type !== 'space'));
  const others = rest.filter(({ kind }) => kind === 'side');
  if (others.length > 1 && others.length < 4 && rest.indexOf(others.at(-1)) - rest.indexOf(others[0]) === others.length - 1) others.forEach((part) => (part.kind = 'card'));
  return { hero: loose || parts[at].picture, rest };
}

/** Short sections without a picture stand together as colored tiles, so a page of plain words has a design as well. */
function onOnePage(parts, parse) {
  const html = parts.map(({ kind, tokens, picture }, i) => {
    const words = parse(tokens);
    if (!kind) return `<section class="part">${words}</section>`;
    const inside = picture ? `${parse([picture])}<div>${words}</div>` : words;
    const row = kind === 'tile' || kind === 'card';
    const starts = row && parts[i - 1]?.kind !== kind;
    const ends = row && parts[i + 1]?.kind !== kind;
    return `${starts ? `<div class="${kind}s">` : ''}<section class="${kind}${picture && kind === 'act' ? ' side' : ''}">${inside}</section>${ends ? '</div>' : ''}`;
  });
  return html.join('');
}

export function documentPage({ title, subtitle, tokens, rtl }, { look, files, date, one }) {
  const { color } = tones(look.color, look.accent);
  const back = color.bg;
  let link = back;
  while (contrast(link, '#ffffff') < 4.5) link = mix(link, '#000000', 0.12);
  const parse = (list) => marked.parser(list, { renderer: renderer(files), gfm: true });
  const { hero, rest: parts } = one ? withHero(sections(tokens, look.website, one)) : { rest: sections(tokens, look.website, one) };
  const body = one ? onOnePage(parts, parse) : parts
    .map(({ kind, tokens: own, picture }) => (kind === 'side' ? `<section class="side">${parse([picture])}<div>${parse(own)}</div></section>` : kind ? `<section class="${kind}">${parse(own)}</section>` : parse(own)))
    .join('');
  const logo = look.logo && files(look.logo);
  const vars = `--color:${back};--on:${textOn(back)};--rib:${color.rib};--onrib:${textOn(color.rib)};--link:${link};--tint:${mix('#ffffff', back, 0.08)};--bar:${mix('#ffffff', back, 0.38)}`;
  return `<!doctype html><html${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="/studio/base.css"><link rel="stylesheet" href="/studio/document.css"><style>:root{${vars}}</style></head><body class="${look.headline}${one ? ' one' : ''}"><header class="head s${hero ? ' hero' : ''}">${hero ? parse([hero]) : '<svg viewBox="0 0 210 34" preserveAspectRatio="none"><path d="M118 42 C150 36 176 22 212 17" stroke-width="13"/></svg>'}<div class="who">${logo ? `<img class="logo" src="${logo}" alt="">${look.name ? `<b>${esc(look.name)}</b>` : ''}` : `<span>${esc(look.name)}</span>`}<span>${esc(date)}</span></div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</header><main>${body}</main><script src="/studio/page.js"></script></body></html>`;
}

/** Page numbers. Chromium prints this in its own page, where none of our styles or fonts are. */
export const documentFooter = (title, look) =>
  `<div style="width:100%;font:7.5pt 'Segoe UI',Helvetica,Arial,sans-serif;color:#6b6b73;padding:0 18mm;display:flex;justify-content:space-between"><span>${esc([look.name, title].filter(Boolean).join(' · '))}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
