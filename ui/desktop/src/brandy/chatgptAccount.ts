/**
 * Signs in to the ChatGPT plan of the user, the way OpenAI offers it to open source apps:
 * https://developers.openai.com/siwc/token-sharing-open-source/sign-in
 * The sign-in stays on this computer and is only used for what the user asks for.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import type { ChatGptModel, ChatGptProblem, ChatGptState } from './api';
import { page, serve, type Fetch } from './localServer';
import { readSealed, writeSealed } from './sealed';

const NAME = 'Brandy Agents';
const FIRST_TIME = 'dynamic_agent_client';
const MAY_USE_PLAN = 'chatgpt.tokens.use.direct';
const SCOPE = `openid profile email offline_access resource.invoke ${MAY_USE_PLAN}`;
const CALLBACK = '/auth/callback';
const PATIENCE = 10 * 60_000;
const SOON = 5 * 60_000;
/** What the plan takes in when OpenAI doesn't say. */
const USUAL_ROOM = 272_000;

const SIGN_IN = 'https://auth.openai.com';
export const API = 'https://api.openai.com/v1';
const TOKENS = `${SIGN_IN}/api/accounts/oauth/token`;

interface Saved {
  /** OpenAI wants to tell computers apart, so each makes up a name once. */
  host: string;
  client?: string;
  email?: string;
  subject?: string;
  identity?: string;
  access?: string;
  refresh?: string;
  until?: number;
  models?: ChatGptModel[];
}

interface Tokens {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  scope?: string;
}

interface Identity {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  nonce?: string;
  email?: string;
}

export class Refused extends Error {
  constructor(readonly problem: ChatGptProblem) {
    super(problem);
  }
}

const random = () => crypto.randomBytes(32).toString('base64url');
const part = (text: string) => JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));

export class ChatGptAccount {
  private readonly file: string;
  private known: Saved | null = null;
  private connecting: globalThis.AbortController | null = null;
  private problem: ChatGptProblem | null = null;
  private renewing: Promise<string> | null = null;

  constructor(
    configDir: string,
    private readonly fetchUrl: Fetch,
    private readonly openPage: (url: string) => void,
    private readonly onChange: (state: ChatGptState) => void
  ) {
    this.file = path.join(configDir, 'chatgpt-sign-in.json');
  }

  /** Read when it is needed, because the system opens it only once the app is ready. */
  private get saved(): Saved {
    return (this.known ??= readSealed<Saved>(this.file) ?? {
      host: `urn:uuid:${crypto.randomUUID()}`,
    });
  }

  state(): ChatGptState {
    const { access, email, models } = this.saved;
    return {
      step: this.connecting ? 'connecting' : access ? 'in' : 'out',
      email: email ?? '',
      models: models ?? [],
      problem: this.problem,
    };
  }

  /** Tells OpenAI what belongs together, without telling what it is. */
  nameFor(what: string): string {
    const text = crypto.createHash('sha256').update(`${this.saved.host} ${what}`).digest('hex');
    return text.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
  }

  /** Opens OpenAI's own page in the browser and waits until the user is done there. */
  async connect(another = false): Promise<ChatGptState> {
    this.connecting?.abort();
    const attempt = new AbortController();
    this.connecting = attempt;
    this.tell(null);
    let problem: ChatGptProblem | null = null;
    try {
      await this.signIn(attempt.signal, another);
      await this.lookForModels();
    } catch (error) {
      if (!attempt.signal.aborted) {
        problem = error instanceof Refused ? error.problem : 'unreachable';
      }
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

  /** False when OpenAI could not be told, so that the sign-in still counts there. */
  async signOut(): Promise<boolean> {
    const { host, client, email, subject, refresh } = this.saved;
    const told = await this.revoke(refresh, client).catch(() => false);
    this.save({ host, client, email, subject });
    this.cancel();
    return told;
  }

  /** A pass for one request. They hold for an hour, and a new one makes the old ones invalid. */
  async pass(renew = false): Promise<string> {
    const { access, until = 0 } = this.saved;
    if (!access) throw new Refused('ended');
    if (!renew && until - Date.now() > SOON) return access;
    this.renewing ??= this.renew().finally(() => (this.renewing = null));
    return this.renewing;
  }

  async lookForModels(): Promise<ChatGptModel[]> {
    const answer = await this.fetchUrl(`${API}/models`, {
      headers: { authorization: `Bearer ${await this.pass()}` },
    });
    if (answer.status === 403) throw new Refused('not-in-plan');
    if (!answer.ok) throw new Error(`Models: ${answer.status}`);
    const { models } = (await answer.json()) as {
      models: { slug: string; display_name: string; visibility: string; context_window?: number }[];
    };
    this.save({
      ...this.saved,
      models: models
        .filter(({ visibility }) => visibility === 'list')
        .map(({ slug, display_name, context_window }) => ({
          id: slug,
          name: display_name,
          room: context_window ?? USUAL_ROOM,
        })),
    });
    return this.saved.models!;
  }

  private async revoke(token?: string, client?: string): Promise<boolean> {
    if (!token || !client) return true;
    const about = await this.fetchUrl(`${SIGN_IN}/.well-known/openid-configuration`);
    const { revocation_endpoint: address } = (await about.json()) as {
      revocation_endpoint: string;
    };
    const form = { token, token_type_hint: 'refresh_token', client_id: client };
    return (await this.post(address, form)).ok;
  }

  private async signIn(cancelled: globalThis.AbortSignal, another: boolean): Promise<void> {
    const { host } = this.saved;
    const { client, identity, email, subject } = another ? ({} as Partial<Saved>) : this.saved;
    const [state, nonce, verifier] = [random(), random(), random()];
    let arrived: (answer: URLSearchParams) => void;
    const answered = new Promise<URLSearchParams>((resolve) => (arrived = resolve));
    const { server, port } = await serve(async (req, res) => {
      const url = new URL(req.url!, 'http://127.0.0.1');
      if (url.pathname !== CALLBACK || url.searchParams.get('state') !== state) {
        return void res.writeHead(404).end();
      }
      if (url.searchParams.has('error')) page(res, 'Not connected', `You can go back to ${NAME}.`);
      else page(res, 'You’re connected', `You can close this page and go back to ${NAME}.`);
      arrived(url.searchParams);
    });
    try {
      const back = `http://127.0.0.1:${port}${CALLBACK}`;
      const question = new URLSearchParams({
        client_id: client ?? FIRST_TIME,
        ...(client ? {} : { agent_name_hint: NAME }),
        ...(client && identity ? { id_token_hint: identity } : {}),
        ...(client && email ? { login_hint: email } : {}),
        ext_agent_host_id: host,
        response_type: 'code',
        redirect_uri: back,
        scope: SCOPE,
        resource: API,
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
      });
      this.openPage(`${SIGN_IN}/api/accounts/authorize?${question}`);
      const answer = await Promise.race([
        answered,
        new Promise<never>((_resolve, reject) => {
          cancelled.addEventListener('abort', () => reject(new Error('Cancelled')));
          setTimeout(() => reject(new Refused('too-late')), PATIENCE).unref();
        }),
      ]);
      if (answer.has('error')) throw new Refused('declined');
      const issued = answer.get('client_id') ?? client;
      if (!issued || issued === FIRST_TIME || (client && issued !== client)) {
        throw new Refused('refused');
      }
      const tokens = await this.tokens({
        grant_type: 'authorization_code',
        client_id: issued,
        code: answer.get('code') ?? '',
        code_verifier: verifier,
        redirect_uri: back,
        resource: API,
      });
      const who = await this.identity(tokens.id_token ?? '', issued);
      if (who.nonce !== nonce || (subject && who.sub !== subject)) throw new Refused('refused');
      if (!tokens.scope?.split(' ').includes(MAY_USE_PLAN)) throw new Refused('not-in-plan');
      if (cancelled.aborted) return;
      this.save({
        host,
        client: issued,
        email: who.email,
        subject: who.sub,
        ...this.kept(tokens),
      });
    } finally {
      server.close();
    }
  }

  private async renew(): Promise<string> {
    const { client, refresh } = this.saved;
    if (!client || !refresh) throw new Refused('ended');
    try {
      const tokens = await this.tokens({
        grant_type: 'refresh_token',
        client_id: client,
        refresh_token: refresh,
        resource: API,
      });
      if (this.saved.client !== client) throw new Refused('ended');
      this.save({ ...this.saved, ...this.kept(tokens) });
      return tokens.access_token;
    } catch (error) {
      if (error instanceof Refused && this.saved.client === client) {
        this.save({ ...this.saved, access: undefined, refresh: undefined });
        this.tell('ended');
      }
      throw error;
    }
  }

  private kept(tokens: Tokens): Partial<Saved> {
    return {
      access: tokens.access_token,
      refresh: tokens.refresh_token ?? this.saved.refresh,
      identity: tokens.id_token ?? this.saved.identity,
      until: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    };
  }

  private async tokens(form: Record<string, string>): Promise<Tokens> {
    const answer = await this.post(TOKENS, form);
    if (answer.status >= 400 && answer.status < 500 && answer.status !== 429) {
      throw new Refused('ended');
    }
    if (!answer.ok) throw new Error(`Sign-in: ${answer.status}`);
    return (await answer.json()) as Tokens;
  }

  private post(address: string, form: Record<string, string>): Promise<Response> {
    return this.fetchUrl(address, {
      signal: AbortSignal.timeout(30_000),
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    });
  }

  private async identity(token: string, client: string): Promise<Identity> {
    const [head, body, signature] = token.split('.');
    if (!signature) throw new Refused('refused');
    const { keys } = (await (await this.fetchUrl(`${SIGN_IN}/.well-known/jwks.json`)).json()) as {
      keys: (globalThis.JsonWebKey & { kid?: string })[];
    };
    const jwk = keys.find(({ kid }) => kid === part(head).kid);
    const holds =
      jwk &&
      crypto.verify(
        'sha256',
        Buffer.from(`${head}.${body}`),
        { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url')
      );
    const who = part(body) as Identity;
    const meant = [who.aud].flat().includes(client) && who.iss === SIGN_IN;
    if (!holds || !meant || who.exp * 1000 < Date.now()) throw new Refused('refused');
    return who;
  }

  private tell(problem: ChatGptProblem | null): void {
    this.problem = problem;
    this.onChange(this.state());
  }

  private save(saved: Saved): void {
    this.known = saved;
    writeSealed(this.file, saved);
  }
}
