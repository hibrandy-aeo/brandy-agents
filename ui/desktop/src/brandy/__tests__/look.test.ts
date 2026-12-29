import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLook, lookFromSite, setLook, takeLogo } from '../studio/look';

let config: string;
const png = Buffer.from('iVBORw0KGgo=', 'base64');

beforeEach(() => {
  config = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-look-'));
});
afterEach(() => fs.rmSync(config, { recursive: true, force: true }));

/** Stands in for brandy-tools, which reads the website. */
function toolsThat(prints: string): string {
  const file = path.join(config, 'brandy-tools');
  fs.writeFileSync(file, `#!/bin/sh\n${prints}\n`, { mode: 0o755 });
  return config;
}

describe('the look of a brand', () => {
  it('starts empty, keeps what is set and leaves other brands alone', () => {
    expect(getLook(config, 'a')).toMatchObject({ color: '', logo: '', picture: '' });
    setLook(config, 'a', { color: '#0f5c4d' });
    setLook(config, 'b', { color: '#ff0000' });
    setLook(config, 'a', { accent: '#f5c450', headline: 'sans' });
    expect(getLook(config, 'a')).toMatchObject({
      color: '#0f5c4d',
      accent: '#f5c450',
      headline: 'sans',
    });
    expect(getLook(config, 'b').color).toBe('#ff0000');
    expect(setLook(config, 'a', { color: 'red; x' }).color).toBe('');
  });

  it('keeps its own copy of a logo and shows none when the file is gone', () => {
    const file = path.join(config, 'My logo.PNG');
    fs.writeFileSync(file, png);
    const look = takeLogo(config, 'brand-1', file);
    fs.rmSync(file);
    expect(look.picture).toMatch(/^data:image\/png;base64,/);
    expect(getLook(config, 'brand-1').logo).toBe(look.logo);
    fs.rmSync(look.logo);
    expect(getLook(config, 'brand-1')).toMatchObject({ logo: '', picture: '' });
    fs.writeFileSync(path.join(config, 'a.txt'), 'x');
    expect(() => takeLogo(config, 'brand-1', path.join(config, 'a.txt'))).toThrow(/PNG/);
  });

  it.skipIf(process.platform === 'win32')(
    'takes what the website has and keeps the rest',
    async () => {
      setLook(config, 'a', { accent: '#f5c450' });
      const bin = toolsThat(`echo '{"color":"#112233","accent":"","logo":""}'`);
      expect(await lookFromSite(config, bin, 'a', 'example.com')).toMatchObject({
        color: '#112233',
        accent: '#f5c450',
      });
      toolsThat('echo "no" >&2; exit 1');
      await expect(lookFromSite(config, bin, 'a', 'example.com')).rejects.toThrow(
        /Pick them yourself/
      );
    }
  );
});
