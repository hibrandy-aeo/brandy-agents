import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { isProtected, readSealed, sealFile, unsealFile, sealWith, writeSealed } from '../sealed';

let dir: string;
let ready: boolean;
const file = (name: string) => path.join(dir, name);
const turned = (text: string) => [...text].reverse().join('');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-sealed-'));
  ready = true;
  sealWith({
    isEncryptionAvailable: () => ready,
    encryptString: (text) => Buffer.from(turned(text)),
    decryptString: (sealed) => turned(sealed.toString()),
    getSelectedStorageBackend: () => 'gnome_libsecret',
  });
});
afterEach(() => {
  sealWith(null);
  fs.rmSync(dir, { recursive: true, force: true });
});

it('writes nothing that can be read and gives it back', () => {
  writeSealed(file('a.json'), { key: 'very secret' });
  expect(fs.readFileSync(file('a.json'), 'utf8')).not.toContain('secret');
  expect(readSealed(file('a.json'))).toEqual({ key: 'very secret' });
});

it('seals what an older version left open', () => {
  fs.writeFileSync(file('a.json'), '{"key":"very secret"}');
  expect(readSealed(file('a.json'))).toEqual({ key: 'very secret' });
  expect(fs.readFileSync(file('a.json'), 'utf8')).toMatch(/^\{"sealed":/);
  expect(readSealed(file('a.json'))).toEqual({ key: 'very secret' });
});

it('seals the keys of the engine while the app is closed', () => {
  fs.writeFileSync(file('secrets.yaml'), 'KEY: abc\n');
  sealFile(file('secrets.yaml'), file('secrets.sealed'));
  expect(fs.readdirSync(dir)).toEqual(['secrets.sealed']);
  unsealFile(file('secrets.yaml'), file('secrets.sealed'));
  expect(fs.readdirSync(dir)).toEqual(['secrets.yaml']);
  expect(fs.readFileSync(file('secrets.yaml'), 'utf8')).toBe('KEY: abc\n');
});

it('prefers the plain file after a crash, because it is newer', () => {
  fs.writeFileSync(file('secrets.yaml'), 'KEY: old\n');
  sealFile(file('secrets.yaml'), file('secrets.sealed'));
  fs.writeFileSync(file('secrets.yaml'), 'KEY: new\n');
  unsealFile(file('secrets.yaml'), file('secrets.sealed'));
  expect(fs.readFileSync(file('secrets.yaml'), 'utf8')).toBe('KEY: new\n');
});

it('leaves everything as it is where the system protects nothing', () => {
  ready = false;
  fs.writeFileSync(file('secrets.yaml'), 'KEY: abc\n');
  sealFile(file('secrets.yaml'), file('secrets.sealed'));
  expect(isProtected()).toBe(false);
  expect(fs.readdirSync(dir)).toEqual(['secrets.yaml']);
});
