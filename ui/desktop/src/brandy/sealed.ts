/**
 * Files that only this user of this computer can read: encrypted with a key that the system
 * keeps for each user. On Windows that is DPAPI.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface Safe {
  isEncryptionAvailable(): boolean;
  encryptString(text: string): Buffer;
  decryptString(sealed: Buffer): string;
  getSelectedStorageBackend?(): string;
}

let safe: Safe | null = null;

/** It can only be opened once the app is ready, so it is asked again each time. */
export const sealWith = (found: Safe | null) => void (safe = found);

export function isProtected(): boolean {
  if (!safe?.isEncryptionAvailable()) return false;
  // Without a keyring Linux "encrypts" with a password that everybody knows.
  return process.platform !== 'linux' || safe.getSelectedStorageBackend?.() !== 'basic_text';
}

const seal = (text: string) =>
  JSON.stringify({ sealed: safe!.encryptString(text).toString('base64') });

/** What `seal` made, or the text itself when it was never sealed. */
function open(text: string): string {
  const sealed = /^\{"sealed":"([^"]+)"\}$/.exec(text.trim())?.[1];
  return sealed ? safe!.decryptString(Buffer.from(sealed, 'base64')) : text;
}

function write(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, text, { mode: 0o600 });
  fs.renameSync(temp, file);
}

/** Null when there is nothing, or when it was sealed by somebody else. */
export function readSealed<T>(file: string): T | null {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const opened = open(text);
    if (opened === text && isProtected()) write(file, seal(text));
    return JSON.parse(opened) as T;
  } catch {
    return null;
  }
}

export function writeSealed(file: string, value: unknown): void {
  const text = JSON.stringify(value);
  write(file, isProtected() ? seal(text) : text);
}

/**
 * The engine reads its keys from a plain file. That file is only there while the app runs: this
 * turns it into a sealed one, and `unsealFile` brings it back before the engine starts.
 */
export function sealFile(plain: string, sealed: string): void {
  if (!isProtected() || !fs.existsSync(plain)) return;
  const text = fs.readFileSync(plain, 'utf8');
  // It could not be opened at the start. Another start may still manage it.
  if (fs.existsSync(sealed)) fs.renameSync(sealed, `${sealed}.old`);
  write(sealed, seal(text));
  if (open(fs.readFileSync(sealed, 'utf8')) !== text) throw new Error('Could not seal the keys.');
  fs.rmSync(plain);
}

/** After a crash both can be there. Then the plain one is newer. */
export function unsealFile(plain: string, sealed: string): void {
  if (!fs.existsSync(sealed)) return;
  if (!fs.existsSync(plain)) write(plain, open(fs.readFileSync(sealed, 'utf8')));
  fs.rmSync(sealed);
}
