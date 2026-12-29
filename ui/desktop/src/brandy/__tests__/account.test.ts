import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrandyAccount } from '../account';
import { read, reply, serve } from '../localServer';

/** Plays hibrandy.com. */
let site: http.Server;
let place: string;
let calls: string[];
let open: boolean;
let refreshes: Set<string>;
let access: string;
let challenge: string;
let who: Record<string, unknown>;
let decide: (question: URLSearchParams) => Record<string, string>;
let confirmed: string | null;
let dir: string;
let account: BrandyAccount;

const grant = () => {
  access = crypto.randomUUID();
  const refresh = crypto.randomUUID();
  refreshes.add(refresh);
  return {
    access_token: access,
    refresh_token: refresh,
    expires_in: 3600,
    account: who,
    two_factor_confirmed_at: confirmed,
  };
};

const make = () =>
  new BrandyAccount(
    place,
    '1.2.3',
    dir,
    fetch,
    (url) => {
      const question = new URL(url).searchParams;
      challenge = question.get('code_challenge')!;
      const back = new URL(question.get('redirect_uri')!);
      const answer = { state: question.get('state')!, ...decide(question) };
      back.search = new URLSearchParams(answer).toString();
      void fetch(back);
    },
    () => {}
  );

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-account-'));
  calls = [];
  open = true;
  refreshes = new Set();
  confirmed = null;
  who = { id: '1', email: 'me@example.com', name: 'Me', two_factor: 'none', updates: false };
  decide = () => ({ code: 'code-1' });
  const served = await serve(async (req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const body = JSON.parse((await read(req)).toString() || '{}');
    if (req.url === '/api/app/about') {
      return reply(res, open ? 200 : 404, { open, account_url: `${place}/app/account` });
    }
    if (req.url === '/api/app/token') {
      const right =
        body.grant_type === 'refresh_token'
          ? refreshes.delete(body.refresh_token)
          : crypto.createHash('sha256').update(body.code_verifier).digest('base64url') ===
            challenge;
      return right ? reply(res, 200, grant()) : reply(res, 400, { error: 'invalid_grant' });
    }
    if (req.url === '/api/app/sign-out') return reply(res, 200, {});
    if (req.headers.authorization !== `Bearer ${access}`) {
      return reply(res, 401, { error: 'invalid_token' });
    }
    who = { ...who, ...body };
    reply(res, 200, who);
  });
  site = served.server;
  place = `http://127.0.0.1:${served.port}`;
  account = make();
});
afterEach(() => {
  site.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('the Brandy account', () => {
  it('is not there until our website says so', async () => {
    open = false;
    expect((await account.look()).open).toBe(false);
    await account.look();
    expect(calls).toHaveLength(1);
  });

  it('signs in through the browser and stays signed in', async () => {
    expect(await account.connect('account')).toMatchObject({
      step: 'in',
      email: 'me@example.com',
      confirmed: false,
      problem: null,
    });
    expect(make().state()).toMatchObject({ step: 'in', email: 'me@example.com' });
  });

  it('opens the same page again when the browser did not load it', async () => {
    const pages: string[] = [];
    account = new BrandyAccount(
      place,
      '1.2.3',
      dir,
      fetch,
      (url) => pages.push(url),
      () => {}
    );
    const connecting = account.connect('account');
    await vi.waitFor(() => expect(pages).toHaveLength(1));
    account.openAgain();
    expect(pages[1]).toBe(pages[0]);
    account.cancel();
    await connecting;
    account.openAgain();
    expect(pages).toHaveLength(2);
  });

  it('counts a second factor only when the website confirmed one', async () => {
    who.two_factor = 'passkey';
    expect((await account.connect('2fa')).confirmed).toBe(false);
    confirmed = new Date().toISOString();
    expect((await account.connect('2fa')).confirmed).toBe(true);
    confirmed = null;
    await account.connect('account');
    expect(account.state().confirmed).toBe(true);
  });

  it('says why it did not work', async () => {
    decide = () => ({ error: 'access_denied' });
    expect(await account.connect('account')).toMatchObject({ step: 'out', problem: 'declined' });
    decide = () => ({ error: 'temporarily_unavailable' });
    expect((await account.connect('account')).problem).toBe('unreachable');
  });

  it('renews once and goes on', async () => {
    await account.connect('account');
    access = 'other';
    expect((await account.setUpdates(true)).updates).toBe(true);
    expect(calls.filter((call) => call === 'POST /api/app/token')).toHaveLength(2);
  });

  it('is signed out when the website ended it', async () => {
    await account.connect('account');
    access = 'other';
    refreshes.clear();
    expect(await account.refresh()).toMatchObject({ step: 'out', problem: 'ended' });
    expect(make().state().step).toBe('out');
  });

  it('forgets the account on this computer also without internet', async () => {
    await account.connect('account');
    site.close();
    site.closeAllConnections();
    expect(await account.signOut()).toBe(false);
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
