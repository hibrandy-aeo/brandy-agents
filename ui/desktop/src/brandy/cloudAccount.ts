/**
 * Connects this computer to Brandy Cloud, for people who have a plan there. The user compares a
 * short code with a page in the browser, so no password is ever typed in this app.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { CloudModel, CloudPlan, CloudProblem, CloudState } from './api';
import type { Fetch } from './localServer';
import { readSealed, writeSealed } from './sealed';

export interface CloudPlace {
  base: string;
  /** Of this app. The service answers nobody who doesn't say it. */
  version: string;
  configDir: string;
  /** How the user finds this computer again in the account. */
  computer: string;
}

interface Known {
  email: string;
  models: CloudModel[];
  plan: CloudPlan | null;
  plansPage: string;
  accountPage: string;
}

interface Saved extends Known {
  token: string;
}

interface Me {
  email: string;
  plan: {
    name: string;
    used_percent: number;
    resets_at: string;
    ending: boolean;
    parallel_requests: number;
  } | null;
  plans_url: string;
  account_url: string;
}

interface Model {
  id: string;
  label: string;
  description: string;
  context_length: number;
}

class Stopped extends Error {
  constructor(readonly problem: CloudProblem) {
    super(problem);
  }
}

const NOBODY: Known = { email: '', models: [], plan: null, plansPage: '', accountPage: '' };

/** How long the service asks to wait, in milliseconds. */
export const waitFor = (answer: Response) => Number(answer.headers.get('retry-after') ?? 2) * 1000;

export class CloudAccount {
  private readonly file: string;
  private known: Saved | null | undefined;
  private connecting: globalThis.AbortController | null = null;
  private code = '';
  private codePage = '';
  private problem: CloudProblem | null = null;

  constructor(
    private readonly place: CloudPlace,
    private readonly fetchUrl: Fetch,
    private readonly openPage: (url: string) => void,
    private readonly onChange: (state: CloudState) => void
  ) {
    this.file = path.join(place.configDir, 'cloud-sign-in.json');
  }

  /** Read when it is needed, because the system opens it only once the app is ready. */
  private get saved(): Saved | null {
    if (this.known === undefined) this.known = readSealed<Saved>(this.file);
    return this.known;
  }

  state(): CloudState {
    const { email, models, plan, plansPage, accountPage } = this.saved ?? NOBODY;
    return {
      step: this.connecting ? 'connecting' : this.saved ? 'in' : 'out',
      code: this.code,
      codePage: this.codePage,
      email,
      models,
      plan,
      plansPage,
      accountPage,
      problem: this.problem,
    };
  }

  async connect(): Promise<CloudState> {
    this.connecting?.abort();
    const attempt = new AbortController();
    this.connecting = attempt;
    this.tell(null);
    let problem: CloudProblem | null = null;
    try {
      const token = await this.askForToken(attempt.signal);
      const known = await this.look(token);
      if (!attempt.signal.aborted) this.save({ token, ...known });
    } catch (error) {
      problem = error instanceof Stopped ? error.problem : 'unreachable';
    }
    if (this.connecting === attempt) {
      this.connecting = null;
      this.tell(problem);
    }
    return this.state();
  }

  cancel(): void {
    this.connecting?.abort();
    this.connecting = null;
    this.tell(null);
  }

  /** Without an answer, what was known still holds. */
  async refresh(): Promise<CloudState> {
    const token = this.saved?.token;
    if (!token) return this.state();
    try {
      const known = await this.look(token);
      if (this.saved?.token === token) {
        this.save({ token, ...known });
        this.tell(this.problem);
      }
    } catch (error) {
      if (error instanceof Stopped) this.end(token);
    }
    return this.state();
  }

  /** False when the service could not be told, so that this computer still counts there. */
  async signOut(): Promise<boolean> {
    const told = await this.send('/v1/device', { method: 'DELETE' }).then(
      ({ ok, status }) => ok || status === 401,
      () => false
    );
    this.forget();
    this.cancel();
    return told;
  }

  /** The service no longer knows this sign-in, for instance because the user ended it there. */
  end(token = this.saved?.token): void {
    if (!token || this.saved?.token !== token) return;
    this.forget();
    this.tell('ended');
  }

  send(
    where: string,
    { headers, ...init }: globalThis.RequestInit & { headers?: Record<string, string> } = {},
    token = this.saved?.token
  ): Promise<Response> {
    return this.fetchUrl(`${this.place.base}${where}`, {
      ...init,
      headers: {
        ...headers,
        'x-brandy-app': this.place.version,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
  }

  private async askForToken(cancelled: globalThis.AbortSignal): Promise<string> {
    const post = (where: string, body: unknown) =>
      this.send(where, { method: 'POST', body: JSON.stringify(body), signal: cancelled });
    const asked = await post('/v1/device/code', { device_name: this.place.computer });
    if (!asked.ok) throw new Error(`Code: ${asked.status}`);
    const { device_code, user_code, verification_uri_complete, expires_in, interval } =
      (await asked.json()) as {
        device_code: string;
        user_code: string;
        verification_uri_complete: string;
        expires_in: number;
        interval: number;
      };
    this.code = user_code;
    this.codePage = verification_uri_complete;
    this.onChange(this.state());
    this.openPage(verification_uri_complete);
    const end = Date.now() + expires_in * 1000;
    let pause = interval * 1000;
    while (Date.now() < end) {
      await wait(pause, undefined, { signal: cancelled });
      // The internet may be gone for a moment while the user is reading an email.
      const answer = await post('/v1/device/token', { device_code }).catch(() => null);
      pause = answer?.status === 429 ? waitFor(answer) : interval * 1000;
      if (answer?.status !== 200 && answer?.status !== 400) continue;
      const { status, access_token } = (await answer.json()) as {
        status: string;
        access_token?: string;
      };
      if (access_token) return access_token;
      throw new Stopped(status === 'denied' ? 'declined' : 'too-late');
    }
    throw new Stopped('too-late');
  }

  private async look(token: string): Promise<Known> {
    const [me, models] = await Promise.all([
      this.get<Me>('/v1/me', token),
      this.get<{ data: Model[] }>('/v1/models', token),
    ]);
    return {
      email: me.email,
      models: models.data.map(({ id, label, description, context_length }) => ({
        id,
        name: label,
        about: description,
        room: context_length,
      })),
      plan: me.plan && {
        name: me.plan.name,
        used: me.plan.used_percent,
        startsAgain: me.plan.resets_at,
        ending: me.plan.ending,
        sideBySide: me.plan.parallel_requests,
      },
      plansPage: me.plans_url,
      accountPage: me.account_url,
    };
  }

  private async get<T>(where: string, token: string): Promise<T> {
    const answer = await this.send(where, { signal: AbortSignal.timeout(20_000) }, token);
    if (answer.status === 401) throw new Stopped('ended');
    if (!answer.ok) throw new Error(`${where}: ${answer.status}`);
    return (await answer.json()) as T;
  }

  private tell(problem: CloudProblem | null): void {
    this.problem = problem;
    this.code = '';
    this.codePage = '';
    this.onChange(this.state());
  }

  private forget(): void {
    this.known = null;
    fs.rmSync(this.file, { force: true });
  }

  private save(saved: Saved): void {
    this.known = saved;
    writeSealed(this.file, saved);
  }
}
