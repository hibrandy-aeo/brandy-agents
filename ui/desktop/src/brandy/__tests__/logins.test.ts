import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logins, siteOf } from '../logins';
import { sealWith } from '../sealed';

let dir: string;
let onClipboard: string;
let logins: Logins;
const turned = (text: string) => [...text].reverse().join('');
const shop = { site: 'shop.example.com/login?x=1', name: ' me@example.com ', password: 'hunter22' };

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-logins-'));
  onClipboard = '';
  sealWith({
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(turned(text)),
    decryptString: (sealed) => turned(sealed.toString()),
    getSelectedStorageBackend: () => 'kwallet6',
  });
  logins = new Logins(dir, {
    readText: async () => onClipboard,
    writeText: async (text) => void (onClipboard = text),
  });
});
afterEach(() => {
  vi.useRealTimers();
  sealWith(null);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('saved logins', () => {
  it('never hands out or writes down a readable password', () => {
    const list = logins.save(shop);
    expect(list).toMatchObject([{ site: 'https://shop.example.com', name: 'me@example.com' }]);
    expect(JSON.stringify(list)).not.toContain('hunter22');
    const file = fs.readFileSync(path.join(dir, 'brandy', 'logins.json'), 'utf8');
    expect(file).not.toContain('hunter22');
    expect(file).not.toContain('example.com');
  });

  it('keeps the password when only the name changes', async () => {
    const [{ id }] = logins.save(shop);
    logins.save({ id, site: shop.site, name: 'new', password: '' });
    await logins.copyPassword(id);
    expect(onClipboard).toBe('hunter22');
    expect(logins.list()).toHaveLength(1);
  });

  it('takes the password off the clipboard, unless something else is there', async () => {
    vi.useFakeTimers();
    const [{ id }] = logins.save(shop);
    await logins.copyPassword(id);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(onClipboard).toBe('');
    await logins.copyPassword(id);
    onClipboard = 'mine';
    await vi.advanceTimersByTimeAsync(31_000);
    expect(onClipboard).toBe('mine');
  });

  it('refuses the same login twice and saves nothing without protection', () => {
    logins.save(shop);
    expect(() => logins.save(shop)).toThrow('already saved');
    sealWith(null);
    expect(() => logins.save({ ...shop, name: 'other' })).toThrow('can’t keep passwords safe');
  });

  it('takes only secure addresses', () => {
    expect(siteOf('https://a.example.com:8443/x')).toBe('https://a.example.com:8443');
    expect(siteOf('http://localhost:3000')).toBe('http://localhost:3000');
    expect(() => siteOf('http://example.com')).toThrow('https');
    expect(() => siteOf('file:///c:/x')).toThrow('https');
    expect(() => siteOf('hello')).toThrow('address of a website');
  });
});
