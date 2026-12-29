// A map of dots inside an own design. The model gives names and numbers; this places the dots
// where the numbers say and moves the names apart, which models get wrong when they draw it.

const plain = (s) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
const safe = (s) => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const number = (s) => {
  const found = /-?\d[\d,]*\.?\d*/.exec(String(s ?? ''));
  return found ? Number(found[0].replace(/,/g, '')) : NaN;
};
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|var\(--[\w-]+\)|(?:rgb|hsl)a?\([\d.,%\s/]+\))$/i;
/** Wider than the real letters, so that names never touch. */
const widthOf = (text, size) => [...text].reduce((sum, c) => sum + (/[il.,:;'|! ]/.test(c) ? 0.32 : /[A-ZMWmw@%]/.test(c) ? 0.8 : c.codePointAt(0) > 0x2e80 ? 1.05 : 0.6), 0) * size;
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const shared = (a, b) => (hits(a, b) ? (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) : 0);

const holdsDot = (box, { cx, cy }) => cx > box.x && cx < box.x + box.w && cy > box.y && cy < box.y + box.h;
/** Where the thin line from a dot to its name ends, and the line as small boxes that names keep off. */
const lineEnd = ({ cx, cy }, box) => [Math.min(box.x + box.w, Math.max(box.x, cx)), Math.min(box.y + box.h, Math.max(box.y, cy))];
function leader(point, box) {
  const [x, y] = lineEnd(point, box);
  return [0.25, 0.4, 0.55, 0.7, 0.85].map((part) => ({ x: point.cx + (x - point.cx) * part - 3, y: point.cy + (y - point.cy) * part - 3, w: 6, h: 6, line: true }));
}

function rangeOf(value, numbers) {
  const found = /^\s*(-?[\d.]+)\s*(?:-|to|,|\.\.)\s*(-?[\d.]+)\s*$/i.exec(value ?? '');
  if (found && Number(found[1]) < Number(found[2])) return [Number(found[1]), Number(found[2])];
  if (numbers.every((n) => n >= 0 && n <= 100)) return [0, 100];
  const [low, high] = [Math.min(...numbers), Math.max(...numbers)];
  const room = (high - low || Math.abs(high) || 1) * 0.08;
  return [low - room, high + room];
}

/** `lines`: "name | left to right | bottom to top | small text | color". */
export function dotsChart(lines, options = {}) {
  const points = String(lines).split(/\r?\n|<br\s*\/?>/i).map((line) => plain(line).replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()))
    .filter((cells) => cells.length >= 3)
    .map(([name, x, y, note = '', color = '']) => ({ name, x: number(x), y: number(y), note, color: COLOR.test(color) ? color : 'var(--color)' }))
    .filter((point) => point.name && Number.isFinite(point.x) && Number.isFinite(point.y));
  if (!points.length) return '';
  const side = (value, otherwise) => Math.min(3840, Math.max(300, Math.round(number(value)) || otherwise));
  const [width, height] = [side(options.width, 960), side(options.height, 800)];
  const type = Math.max(15, Math.round(number(options.size) || Math.min(width, height) / 40));
  const small = Math.round(type * 0.76);
  const dot = Math.round(type * 0.52);
  const axis = Math.round(type * 1.9);
  const plot = { x: axis, y: axis, w: width - axis * 2, h: height - axis * 2 };
  const [x0, x1] = rangeOf(options.x, points.map((p) => p.x));
  const [y0, y1] = rangeOf(options.y, points.map((p) => p.y));
  const inside = (v) => Math.min(1, Math.max(0, v));
  for (const point of points) {
    point.cx = plot.x + inside((point.x - x0) / (x1 - x0)) * plot.w;
    point.cy = plot.y + plot.h - inside((point.y - y0) / (y1 - y0)) * plot.h;
  }
  const halfX = plot.x + plot.w / 2;
  const halfY = plot.y + plot.h / 2;
  const corners = String(options.corners ?? '').split('|').map(plain);
  const cornerSize = Math.round(type * 1.05);
  const titles = corners.map((text, i) => {
    const w = widthOf(text.toUpperCase(), cornerSize) + text.length * 1.5;
    const x = i % 2 ? plot.x + plot.w - type - w : plot.x + type;
    const y = i < 2 ? plot.y + type * 0.8 : plot.y + plot.h - type * 0.8 - cornerSize;
    return { text, i, x, y, w, h: cornerSize * 1.2 };
  }).filter((title) => title.text && title.i < 4);
  const fixed = [...titles, ...points.map((p) => ({ x: p.cx - dot - 3, y: p.cy - dot - 3, w: dot * 2 + 6, h: dot * 2 + 6 }))];
  // The most crowded dots choose first, because they have the fewest free places.
  const near = (p) => points.filter((q) => Math.hypot(p.cx - q.cx, p.cy - q.cy) < type * 9).length;
  const order = [...points].sort((a, b) => near(b) - near(a));
  // Later rounds move a name whose place got worse because of the ones after it.
  for (const point of [...order, ...order, ...order]) {
    const taken = [...fixed, ...points.flatMap((other) => (other === point || !other.label ? [] : other.keeps))];
    const w = Math.max(widthOf(point.name, type), widthOf(point.note, small)) + 4;
    const h = type * 1.15 + (point.note ? small * 1.35 : 0);
    let best;
    for (const far of [0, 1.2, 2.6, 4.2, 6.5, 9]) {
      const gap = dot + type * 0.35 + far * type;
      const [l, r, t, b] = [point.cx - gap - w, point.cx + gap, point.cy - gap - h, point.cy + gap];
      const [cx, cy] = [point.cx - w / 2, point.cy - h / 2];
      const spots = [[r, cy], [l, cy], [cx, b], [cx, t], [r, t + h / 2], [r, b - h / 2], [l, t + h / 2], [l, b - h / 2]];
      spots.forEach(([x, y], i) => {
        const box = { x, y, w, h };
        const out = Math.max(0, plot.x + 4 - x) + Math.max(0, x + w - plot.x - plot.w + 4) + Math.max(0, plot.y + 4 - y) + Math.max(0, y + h - plot.y - plot.h + 4);
        const onLine = (x < halfX && x + w > halfX ? 1 : 0) + (y < halfY && y + h > halfY ? 1 : 0);
        const crossed = far ? taken.filter((other) => leader(point, box).some((bit) => hits(bit, other)) && !holdsDot(other, point)).length : 0;
        const cost = taken.reduce((sum, other) => sum + shared(box, other) * (other.line ? 60 : 10), 0) + out * 400 + onLine * type * 22 + crossed * type * 30 + far * type * 6 + i;
        if (!best || cost < best.cost) best = { ...box, cost, far };
      });
    }
    point.label = best;
    point.keeps = [{ x: best.x - 3, y: best.y - 2, w: best.w + 6, h: best.h + 4 }, ...(best.far ? leader(point, best) : [])];
  }
  const text = (x, y, words, size, more = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" ${more}>${safe(words)}</text>`;
  const tint = ['var(--color)', 'var(--accent)', 'var(--ink)', 'var(--ink)'];
  const fields = [0, 1, 2, 3].map((i) => `<rect x="${i % 2 ? halfX : plot.x}" y="${i < 2 ? plot.y : halfY}" width="${plot.w / 2}" height="${plot.h / 2}" fill="${tint[i]}" fill-opacity="${i < 2 ? 0.1 : 0.035}"/>`).join('');
  const drawn = points.map(({ cx, cy, color, name, note, label }) => {
    const left = label.x + label.w < cx;
    const middle = !left && label.x <= cx;
    const at = left ? label.x + label.w : middle ? label.x + label.w / 2 : label.x;
    const anchor = `text-anchor="${left ? 'end' : middle ? 'middle' : 'start'}" fill="currentColor"`;
    const end = lineEnd({ cx, cy }, label);
    return `${label.far ? `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${end[0].toFixed(1)}" y2="${end[1].toFixed(1)}" stroke="currentColor" stroke-opacity=".45" stroke-width="1.5"/>` : ''}<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${dot}" fill="${color}" stroke="var(--paper)" stroke-width="2"/>${text(at, label.y + type * 0.92, name, type, `${anchor} font-weight="700"`)}${note ? text(at, label.y + type * 1.15 + small * 1.02, note, small, `${anchor} fill-opacity=".72"`) : ''}`;
  }).join('');
  const names = [
    options.top && text(halfX, axis * 0.62, `↑ ${plain(options.top)}`, type, 'text-anchor="middle" font-weight="700" fill="currentColor"'),
    options.bottom && text(halfX, height - axis * 0.3, `↓ ${plain(options.bottom)}`, type, 'text-anchor="middle" font-weight="700" fill="currentColor"'),
    options.left && `<g transform="translate(${(axis * 0.62).toFixed(1)} ${halfY}) rotate(-90)">${text(0, 0, `${plain(options.left)}`, type, 'text-anchor="middle" font-weight="700" fill="currentColor"')}</g>`,
    options.right && `<g transform="translate(${(width - axis * 0.35).toFixed(1)} ${halfY}) rotate(-90)">${text(0, 0, `${plain(options.right)}`, type, 'text-anchor="middle" font-weight="700" fill="currentColor"')}</g>`,
  ].filter(Boolean).join('');
  const cornersDrawn = titles.map((title) => text(title.i % 2 ? title.x + title.w : title.x, title.y + cornerSize * 0.9, title.text.toUpperCase(), cornerSize, `text-anchor="${title.i % 2 ? 'end' : 'start'}" font-weight="800" letter-spacing="1" fill="currentColor" fill-opacity=".6"`)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="display:block;font-family:var(--body)">${fields}<path d="M${halfX} ${plot.y}V${plot.y + plot.h}M${plot.x} ${halfY}H${plot.x + plot.w}" stroke="currentColor" stroke-width="2"/><rect x="${plot.x}" y="${plot.y}" width="${plot.w}" height="${plot.h}" fill="none" stroke="currentColor" stroke-width="2"/>${cornersDrawn}${names}${drawn}</svg>`;
}

const ATTRIBUTE = /([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
/** Every <dots ...>lines</dots> in a page becomes its drawing. */
export const drawDots = (page) =>
  page.replace(/<dots\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/dots>/gi, (whole, head, lines) => {
    const options = Object.fromEntries([...head.matchAll(ATTRIBUTE)].map(([, key, a, b]) => [key.toLowerCase().replace(/^data-/, ''), a ?? b]));
    return dotsChart(lines, options) || whole;
  });
