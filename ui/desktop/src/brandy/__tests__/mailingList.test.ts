import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { read, reply, serve } from '../localServer';
import { MailingList } from '../mailingList';

/** Plays hibrandy.com. */
let site: http.Server;
let place: string;
let calls: { url: string; body: Record<string, string> }[];
let status: number;
let error: string;
let dir: string;

const make = (where = place) => new MailingList(where, '1.2.3', dir, fetch);

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-mail-'));
  calls = [];
  status = 200;
  error = 'unavailable';
  const served = await serve(async (req, res) => {
    calls.push({ url: req.url!, body: JSON.parse((await read(req)).toString()) });
    if (status !== 200) return reply(res, status, { error });
    if (req.url === '/api/app/emails') return reply(res, 200, { stop: 'token-1' });
    res.writeHead(204).end();
  });
  site = served.server;
  place = `http://127.0.0.1:${served.port}`;
});
afterEach(() => {
  site.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('the mailing list', () => {
  it('sends the address with the words people agreed to, and only once', async () => {
    const list = make();
    expect(await list.join(' me@example.com ')).toBe('me@example.com');
    await list.send();
    await make().send();
    expect(calls).toHaveLength(1);
    expect(Object.keys(calls[0].body).sort()).toEqual([
      'agreed_at',
      'app_version',
      'email',
      'wording',
    ]);
    expect(calls[0].body.wording).toContain('Unsubscribe anytime');
    expect(make().email()).toBe('me@example.com');
  });

  it('keeps an address that our website could not take, and tries again', async () => {
    status = 404;
    expect(await make().join('me@example.com')).toBe('me@example.com');
    const agreed = calls[0].body.agreed_at;
    status = 200;
    await make().send();
    expect(calls[1].body.agreed_at).toBe(agreed);
    await make().send();
    expect(calls).toHaveLength(2);
  });

  it('works without the internet', async () => {
    site.close();
    const list = make('http://127.0.0.1:9');
    expect(await list.join('me@example.com')).toBe('me@example.com');
    await list.leave();
    expect(list.email()).toBe('');
  });

  it('refuses what is not an address', async () => {
    await expect(make().join('me')).rejects.toThrow('name@example.com');
    expect(calls).toHaveLength(0);
    status = 400;
    error = 'invalid_email';
    await expect(make().join('me@example.c')).rejects.toThrow('name@example.com');
    expect(make().email()).toBe('');
  });

  it('does not blame the address when our website refuses something else', async () => {
    status = 400;
    error = 'invalid_request';
    expect(await make().join('me@example.com')).toBe('me@example.com');
  });

  it('has our website delete the address, and never sends one that was taken back', async () => {
    const list = make();
    await list.join('me@example.com');
    status = 500;
    await expect(list.leave()).rejects.toThrow('can’t be reached');
    expect(list.email()).toBe('me@example.com');
    status = 200;
    await list.leave();
    expect(calls.at(-1)).toEqual({ url: '/api/app/emails/stop', body: { stop: 'token-1' } });

    status = 503;
    await list.join('you@example.com');
    status = 200;
    await list.leave();
    const before = calls.length;
    await make().send();
    expect(calls).toHaveLength(before);
  });
});
