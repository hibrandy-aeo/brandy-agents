/**
 * The free Brandy account, one for this app and hibrandy.com. The user signs in on our page in the
 * browser, so no password and no code is ever typed here. Until that page is open for everybody the
 * app behaves as if there were no accounts.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AccountNeed, AccountProblem, AccountState } from './api';
import { page, serve, type Fetch } from './localServer';
import { readSealed, writeSealed } from './sealed';

export const ACCOUNT_PLACE = 'https://hibrandy.com';
const CLIENT = 'brandy-agents';
const CALLBACK = '/account/callback';
const PATIENCE_MS = 10 * 60_000;
const ASK_AGAIN_MS = 5 * 60_000;
const CLOSED_FOR_MS = 60 * 60_000;
/** The screen where a second factor was confirmed counts for this long on this computer. */
const CONFIRMED_FOR_MS = 7 * 24 * 60 * 60_000;
const SOON_MS = 60_000;
/** What people read beside the box. Our server keeps it with their yes. */
const UPDATES = 'Send me tips and updates. No spam. Unsubscribe anytime.';

interface Who {
  id: string;
  email: string;
  name: string;
  two_factor: 'none' | 'passkey' | 'totp';
  updates: boolean;
}

interface Saved {
  access: string;
  refresh: string;
  until: number;
  confirmedAt: number;
  who: Who;
}

interface Tokens {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  account: Who;
  two_factor_confirmed_at?: string | null;
}

interface About {
  open: boolean;
  terms_url: string;
  privacy_url: string;
  account_url: string;
}

class Stopped extends Error {
  constructor(readonly problem: AccountProblem) {
    super(problem);
  }
}

const random = () => crypto.randomBytes(32).toString('base64url');

export class BrandyAccount {
  private readonly file: string;
  private known: Saved | null | undefined;
  private about: { found: About | null; at: number } | null = null;
  private connecting: globalThis.AbortController | null = null;
  private signInPage = '';
  private problem: AccountProblem | null = null;
  private renewing: Promise<Saved> | null = null;

  constructor(
    private readonly place: string,
    private readonly version: string,
    configDir: string,
    private readonly fetchUrl: Fetch,
    private readonly openPage: (url: string) => void,
    private readonly onChange: (state: AccountState) => void
  ) {
    this.file = path.join(configDir, 'account-sign-in.json');
  }

  state(): AccountState {
    const { who, confirmedAt } = this.saved ?? { who: null, confirmedAt: 0 };
    return {
      step: this.connecting ? 'connecting' : who ? 'in' : 'out',
      email: who?.email ?? '',
      name: who?.name ?? '',
      twoFactor: who?.two_factor ?? 'none',
      confirmed: !!who && Date.now() - confirmedAt < CONFIRMED_FOR_MS,
      updates: who?.updates ?? false,
      open: !!this.about?.found?.open,
      accountPage: this.about?.found?.account_url ?? `${this.place}/app/account`,
      problem: this.problem,
    };
  }

  /** Asks whether people can have an account yet. Without an answer, they can't. */
  async look(): Promise<AccountState> {
    const fresh = this.about?.found?.open ? ASK_AGAIN_MS : CLOSED_FOR_MS;
    if (!this.about || Date.now() - this.about.at > fresh) {
      const found = await this.send('/api/app/about', { signal: AbortSignal.timeout(4000) })
        .then(async (answer) => (answer.ok ? ((await answer.json()) as About) : null))
        .catch(() => null);
      this.about = { found, at: Date.now() };
    }
    return this.state();
  }

  async connect(need: AccountNeed): Promise<AccountState> {
    this.connecting?.abort();
    const attempt = (this.connecting = new AbortController());
    this.tell(null);
    let problem: AccountProblem | null = null;
    try {
      const saved = await this.signIn(attempt.signal, need);
      if (!attempt.signal.aborted) this.save(saved);
    } catch (error) {
      problem = error instanceof Stopped ? error.problem : 'unreachable';
    }
    if (this.connecting !== attempt) return this.state();
    this.connecting = null;
    this.tell(attempt.signal.aborted ? null : problem);
    return this.state();
  }

  /** The same page once more, for a browser that did not load it. */
  openAgain(): void {
    if (this.connecting) this.openPage(this.signInPage);
  }

  cancel(): void {
    this.connecting?.abort();
  }

  /** What changed on our website since. */
  async refresh(): Promise<AccountState> {
    if (this.saved) {
      try {
        await this.keep(await this.ask('GET'));
      } catch {
        // The last known state is still the best answer.
      }
    }
    return this.state();
  }

  async setUpdates(updates: boolean): Promise<AccountState> {
    await this.keep(await this.ask('PATCH', { updates, wording: UPDATES }));
    return this.state();
  }

  /** False when our server could not be told. This computer forgets the account either way. */
  async signOut(): Promise<boolean> {
    const refresh = this.saved?.refresh;
    this.forget(null);
    if (!refresh) return true;
    return this.post('/api/app/sign-out', { refresh_token: refresh }).then(
      ({ ok }) => ok,
      () => false
    );
  }

  private get saved(): Saved | null {
    if (this.known === undefined) this.known = readSealed<Saved>(this.file);
    return this.known;
  }

  private async signIn(cancelled: globalThis.AbortSignal, need: AccountNeed): Promise<Saved> {
    const [state, verifier] = [random(), random()];
    let arrived: (answer: URLSearchParams) => void;
    const answered = new Promise<URLSearchParams>((resolve) => (arrived = resolve));
    const { server, port } = await serve(async (req, res) => {
      const url = new URL(req.url!, 'http://127.0.0.1');
      if (url.pathname !== CALLBACK || url.searchParams.get('state') !== state) {
        return void res.writeHead(404).end();
      }
      if (url.searchParams.has('error')) {
        page(res, 'Not signed in', 'You can go back to Brandy Agents.');
      } else {
        page(res, 'You’re signed in', 'You can close this page and go back to Brandy Agents.');
      }
      arrived(url.searchParams);
    });
    try {
      const back = `http://127.0.0.1:${port}${CALLBACK}`;
      const question = new URLSearchParams({
        client: CLIENT,
        state,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        redirect_uri: back,
        need,
      });
      this.signInPage = `${this.place}/app/sign-in?${question}`;
      this.openPage(this.signInPage);
      const answer = await Promise.race([
        answered,
        new Promise<never>((_resolve, reject) => {
          cancelled.addEventListener('abort', () => reject(new Error('Cancelled')));
          setTimeout(() => reject(new Stopped('too-late')), PATIENCE_MS).unref();
        }),
      ]);
      const error = answer.get('error');
      if (error) throw new Stopped(error === 'access_denied' ? 'declined' : 'unreachable');
      return await this.tokens({
        grant_type: 'authorization_code',
        code: answer.get('code') ?? '',
        code_verifier: verifier,
        redirect_uri: back,
        // Signing in again for the second factor is still the same computer.
        ...(this.saved ? { replaces: this.saved.refresh } : {}),
      });
    } finally {
      server.close();
    }
  }

  private async tokens(form: Record<string, string>): Promise<Saved> {
    const answer = await this.post('/api/app/token', form);
    if (answer.status === 400) throw new Stopped('ended');
    if (!answer.ok) throw new Stopped('unreachable');
    const tokens = (await answer.json()) as Tokens;
    return {
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      until: Date.now() + tokens.expires_in * 1000,
      confirmedAt: tokens.two_factor_confirmed_at
        ? Date.parse(tokens.two_factor_confirmed_at)
        : (this.saved?.confirmedAt ?? 0),
      who: tokens.account,
    };
  }

  /** One at a time, because each refresh token works once. */
  private renew(): Promise<Saved> {
    const refresh = this.saved!.refresh;
    this.renewing ??= this.tokens({ grant_type: 'refresh_token', refresh_token: refresh })
      .then((saved) => {
        if (this.saved?.refresh !== refresh) throw new Stopped('ended');
        this.save(saved);
        return saved;
      })
      .catch((error) => {
        if (error instanceof Stopped && error.problem === 'ended' && this.saved) {
          this.forget('ended');
        }
        throw error;
      })
      .finally(() => (this.renewing = null));
    return this.renewing;
  }

  private async ask(method: 'GET' | 'PATCH', body?: unknown): Promise<Who> {
    if (!this.saved) throw new Stopped('ended');
    const attempt = ({ access }: Saved) =>
      this.send('/api/app/me', {
        method,
        signal: AbortSignal.timeout(20_000),
        headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const saved = this.saved.until - Date.now() < SOON_MS ? await this.renew() : this.saved;
    let answer = await attempt(saved);
    if (answer.status === 401) answer = await attempt(await this.renew());
    if (!answer.ok) throw new Error('Your account can’t be reached. Try again in a moment.');
    return (await answer.json()) as Who;
  }

  private async keep(who: Who): Promise<void> {
    if (!this.saved) return;
    this.save({ ...this.saved, who });
    this.tell(null);
  }

  private post(where: string, body: unknown): Promise<Response> {
    return this.send(where, {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  private send(where: string, init: globalThis.RequestInit): Promise<Response> {
    const headers = { 'user-agent': `Brandy-Agents/${this.version}`, ...init.headers };
    return this.fetchUrl(`${this.place}${where}`, { ...init, headers });
  }

  private forget(problem: AccountProblem | null): void {
    this.known = null;
    fs.rmSync(this.file, { force: true });
    this.tell(problem);
  }

  private save(saved: Saved): void {
    this.known = saved;
    writeSealed(this.file, saved);
  }

  private tell(problem: AccountProblem | null): void {
    this.problem = problem;
    this.onChange(this.state());
  }
}
