// The colors a logo is made of. A logo says more about a brand than the style sheet of its site.
import { inflateSync } from 'node:zlib';
import { toHex } from './look.js';

const hex = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** Every few points of a PNG as [r, g, b], without the see-through ones. Nothing for rare kinds. */
function points(png) {
  if (png.length < 33 || png.readUInt32BE(0) !== 0x89504e47) return [];
  const [width, height, depth, kind, , , woven] = [png.readUInt32BE(16), png.readUInt32BE(20), ...png.subarray(24, 29)];
  const size = { 2: 3, 3: 1, 6: 4 }[kind];
  if (depth !== 8 || !size || woven || width * height > 4_000_000) return [];
  const data = [];
  let palette;
  let clear;
  for (let at = 8; at + 12 <= png.length; ) {
    const length = png.readUInt32BE(at);
    const name = png.toString('latin1', at + 4, at + 8);
    const part = png.subarray(at + 8, at + 8 + length);
    if (name === 'IDAT') data.push(part);
    if (name === 'PLTE') palette = part;
    if (name === 'tRNS') clear = part;
    at += 12 + length;
  }
  const line = width * size;
  const raw = inflateSync(Buffer.concat(data), { maxOutputLength: (line + 1) * height + 1024 });
  const step = Math.max(1, Math.floor(Math.min(width, height) / 100));
  const found = [];
  let above = new Uint8Array(line);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)];
    const row = new Uint8Array(raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1)));
    for (let i = 0; filter && i < line; i++) {
      const [left, up, corner] = [i < size ? 0 : row[i - size], above[i], i < size ? 0 : above[i - size]];
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      row[i] += filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : a <= b && a <= c ? left : b <= c ? up : corner;
    }
    above = row;
    if (y % step) continue;
    for (let x = 0; x < width; x += step) {
      const at = x * size;
      if (kind === 3) {
        const i = row[at];
        if ((clear?.[i] ?? 255) > 200 && palette) found.push([palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2]]);
      } else if (kind === 2 || row[at + 3] > 200) found.push([row[at], row[at + 1], row[at + 2]]);
    }
  }
  return found;
}

/** Up to three strong colors of a PNG or SVG logo, the one that covers most first. Grey, black and white do not count. */
export function logoColors({ data, ext }) {
  const groups = new Map();
  const add = (r, g, b) => {
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    if (max < 70 || (max - min) / max < 0.4) return;
    const turn = max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    const at = Math.round(turn * 2) % 12;
    const group = groups.get(at) ?? groups.set(at, { all: 0, each: new Map() }).get(at);
    group.all++;
    const color = hex(r, g, b);
    group.each.set(color, (group.each.get(color) ?? 0) + 1);
  };
  try {
    if (ext === 'png') for (const point of points(data)) add(...point);
    if (ext === 'svg') for (const [raw] of String(data).matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\([^)]*\)/gi)) {
      const color = toHex(raw);
      if (color) add(...[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));
    }
  } catch {
    return [];
  }
  const sum = [...groups.values()].reduce((all, group) => all + group.all, 0);
  return [...groups.values()]
    .filter((group) => group.all > sum * 0.03)
    .sort((a, b) => b.all - a.all)
    .slice(0, 3)
    .map((group) => [...group.each].sort((a, b) => b[1] - a[1])[0][0]);
}
