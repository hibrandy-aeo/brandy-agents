import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { fileOfPage, pageAddress } from './fileAddress';
import { answerPage } from './pageServer';

vi.mock('electron', () => ({}));

let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
  fs.writeFileSync(path.join(dir, 'my page.html'), '<h1>Hi</h1>');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'x');
});
afterAll(() => fs.rmSync(dir, { recursive: true }));

const ask = (file: string, allow = (one: string) => one) =>
  answerPage(new globalThis.Request(pageAddress(file, 5)), allow);

it('turns a file into an address and back, on both kinds of computers', () => {
  expect(fileOfPage(pageAddress('/home/a b/ü#1.html'))).toBe('/home/a b/ü#1.html');
  expect(fileOfPage(pageAddress('C:\\Sites\\a b\\index.html'))).toBe('C:/Sites/a b/index.html');
  const style = new URL('css/style.css', pageAddress('/site/index.html', 9)).href;
  expect(fileOfPage(style)).toBe('/site/css/style.css');
});

it('shows a page that can run but not send anything out', async () => {
  const answer = await ask(path.join(dir, 'my page.html'));
  expect(await answer.text()).toBe('<h1>Hi</h1>');
  expect(answer.headers.get('content-type')).toMatch('text/html');
  const rules = answer.headers.get('content-security-policy')!;
  expect(rules).toMatch("default-src 'none'");
  expect(rules).toMatch('sandbox allow-scripts');
  expect(rules).not.toMatch(/connect-src|allow-same-origin/);
});

it('gives nothing but the parts of a page, and only from allowed folders', async () => {
  expect((await ask(path.join(dir, 'secret.txt'))).status).toBe(415);
  const refuse = () => {
    throw new Error('outside');
  };
  expect((await ask(path.join(dir, 'my page.html'), refuse)).status).toBe(404);
});
