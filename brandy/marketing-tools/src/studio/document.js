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
    return `<table${rows.length < 9 ? ' class="short"' : ''}><colgroup>${columns}</colgroup>${header.some((c) => c.text.trim()) ? `<thead><tr>${header.map((c, i) => cell('th', c, i)).join('')}</tr></thead>` : ''}<tbody>${rows.map((row) => `<tr>${row.map((c, i) => cell('td', c, i)).join('')}</tr>`).join('')}</tbody></table>`;
  };
  return r;
}

const isPicture = (token) => token?.type === 'paragraph' && token.tokens?.length === 1 && token.tokens[0].type === 'image';
const PLAIN = new Set(['heading', 'paragraph', 'list', 'text']);

/**
 * A section with a picture right under its heading gets it beside its words, and a short last
 * section that says where to go gets the color of the brand.
 */
function sections(tokens, website) {
  const groups = [[]];
  for (const token of tokens) {
    if (token.type === 'heading' && token.depth === 2) groups.push([]);
    groups.at(-1).push(token);
  }
  const host = String(website ?? '').replace(/^https?:\/\/(www\.)?|\/$/g, '');
  return groups.filter((group) => group.length).map((group, i, all) => {
    if (isPicture(group[1]) && group.length > 2) return { kind: 'side', tokens: [group[0], ...group.slice(2)], picture: group[1] };
    const words = group.map((token) => token.raw).join('');
    const last = i > 0 && i === all.length - 1 && group[0].type === 'heading' && words.length < 420 && group.every(({ type }) => PLAIN.has(type));
    return { kind: last && ((host && words.includes(host)) || /\S@\S+\.\w|https?:/.test(words)) ? 'act' : '', tokens: group };
  });
}

export function documentPage({ title, subtitle, tokens, rtl }, { look, files, date }) {
  const { color } = tones(look.color, look.accent);
  const back = color.bg;
  let link = back;
  while (contrast(link, '#ffffff') < 4.5) link = mix(link, '#000000', 0.12);
  const parse = (list) => marked.parser(list, { renderer: renderer(files), gfm: true });
  const body = sections(tokens, look.website)
    .map(({ kind, tokens: own, picture }) => (kind === 'side' ? `<section class="side">${parse([picture])}<div>${parse(own)}</div></section>` : kind ? `<section class="${kind}">${parse(own)}</section>` : parse(own)))
    .join('');
  const logo = look.logo && files(look.logo);
  const vars = `--color:${back};--on:${textOn(back)};--rib:${color.rib};--link:${link};--tint:${mix('#ffffff', back, 0.08)};--bar:${mix('#ffffff', back, 0.38)}`;
  return `<!doctype html><html${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="/studio/base.css"><link rel="stylesheet" href="/studio/document.css"><style>:root{${vars}}</style></head><body class="${look.headline}"><header class="head s"><svg viewBox="0 0 210 34" preserveAspectRatio="none"><path d="M118 42 C150 36 176 22 212 17" stroke-width="13"/></svg><div class="who">${logo ? `<img class="logo" src="${logo}" alt="">${look.name ? `<b>${esc(look.name)}</b>` : ''}` : `<span>${esc(look.name)}</span>`}<span>${esc(date)}</span></div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</header><main>${body}</main><script src="/studio/page.js"></script></body></html>`;
}

/** Page numbers. Chromium prints this in its own page, where none of our styles or fonts are. */
export const documentFooter = (title, look) =>
  `<div style="width:100%;font:7.5pt 'Segoe UI',Helvetica,Arial,sans-serif;color:#6b6b73;padding:0 18mm;display:flex;justify-content:space-between"><span>${esc([look.name, title].filter(Boolean).join(' · '))}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
