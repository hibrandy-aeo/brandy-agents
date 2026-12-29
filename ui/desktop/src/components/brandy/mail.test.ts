import { expect, it } from 'vitest';
import { mailTo } from './mail';

const bodyOf = (address: string) => new URL(address).searchParams.get('body');

it('writes to the people behind the app, always under the same subject', () => {
  const address = mailTo('More & better\nposts');
  expect(address).toMatch(
    /^mailto:hello@brandilite\.com\?subject=Support%20Inquiry%20for%20Brandy%20Agents&body=/
  );
  expect(bodyOf(address)).toBe('More & better\nposts');
});

it('keeps the address short enough for Windows', () => {
  const address = mailTo('😀 ü "quoted" '.repeat(400));
  expect(address.length).toBeLessThanOrEqual(2000);
  expect(address.length).toBeGreaterThan(1900);
  expect(bodyOf(address)).toMatch(/^😀 ü "quoted" .+ \[\.\.\.\]$/);
});
