import { expect, it } from 'vitest';
import { sheetOf } from '../studio/sheet';

const shots = (count: number, width: number, height: number) =>
  Array.from({ length: count }, (_, i) => ({ name: String(i), width, height }));

it.each([
  ['three posts', shots(3, 1080, 1350)],
  ['ten slides', shots(10, 1080, 1350)],
  ['a long page and its phone version', [...shots(1, 1280, 9000), ...shots(1, 390, 14000)]],
])('puts %s into one picture of a size that costs little', (_name, seen) => {
  const { html, width, height } = sheetOf(seen);
  expect(width).toBeLessThanOrEqual(1500);
  expect(height).toBeLessThanOrEqual(1140);
  for (const { name } of seen) expect(html).toContain(`/shots/${name})`);
});
