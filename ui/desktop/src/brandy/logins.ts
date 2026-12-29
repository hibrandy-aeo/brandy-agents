/**
 * Logins of the user for websites. They are only ever written down encrypted, and a password never
 * leaves this process other than to the clipboard, when the user asks for that.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import type { NewLogin, SavedLogin } from './api';
import { isProtected, readSealed, writeSealed } from './sealed';

interface Login extends SavedLogin {
  password: string;
}

const CLEAR_AFTER_MS = 30_000;
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Only the address up to the first slash, because a login belongs to a whole site. */
export function siteOf(address: string): string {
  const typed = address.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new Error('This is not the address of a website. Try something like example.com.');
  }
  const local = LOCAL.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('Only sites with a secure address (https) can be saved.');
  }
  if (!local && !url.hostname.includes('.')) {
    throw new Error('This is not the address of a website. Try something like example.com.');
  }
  return url.origin;
}

const bare = (site: string) => site.replace(/^\w+:\/\/(www\.)?/, '');

interface Clipboard {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
}

export class Logins {
  private readonly file: string;

  constructor(
    configDir: string,
    private readonly clipboard: Clipboard
  ) {
    this.file = path.join(configDir, 'brandy', 'logins.json');
  }

  canSave(): boolean {
    return isProtected();
  }

  list(): SavedLogin[] {
    return this.all()
      .map(({ id, site, name, at }) => ({ id, site, name, at }))
      .sort((a, b) => bare(a.site).localeCompare(bare(b.site)));
  }

  save({ id, site, name, password }: NewLogin): SavedLogin[] {
    if (!this.canSave()) throw new Error('This computer can’t keep passwords safe.');
    const all = this.all();
    const old = all.find((login) => login.id === id);
    const secret = password || old?.password;
    if (!secret) throw new Error('Enter the password.');
    const origin = siteOf(site);
    const twin = all.find(
      (login) => login.id !== id && login.site === origin && login.name === name.trim()
    );
    if (twin) throw new Error('This login is already saved. Change that one instead.');
    const login: Login = {
      id: old?.id ?? crypto.randomUUID(),
      site: origin,
      name: name.trim(),
      password: secret,
      at: Date.now(),
    };
    writeSealed(this.file, [...all.filter((one) => one !== old), login]);
    return this.list();
  }

  remove(id: string): SavedLogin[] {
    writeSealed(
      this.file,
      this.all().filter((login) => login.id !== id)
    );
    return this.list();
  }

  async copyPassword(id: string): Promise<void> {
    const { password } = this.find(id);
    await this.clipboard.writeText(password);
    setTimeout(async () => {
      if ((await this.clipboard.readText()) === password) await this.clipboard.writeText('');
    }, CLEAR_AFTER_MS).unref();
  }

  siteOf(id: string): string {
    return this.find(id).site;
  }

  private find(id: string): Login {
    const login = this.all().find((one) => one.id === id);
    if (!login) throw new Error('This login is gone.');
    return login;
  }

  private all(): Login[] {
    return readSealed<Login[]>(this.file) ?? [];
  }
}
