/** Where the tools of the agents come in, to work in the browser of the app. */
import type { SavedLogin } from '../api';
import type { Browser, Secret } from './browser';
import { actionsOn, openDoor, Told, type ActionArgs, type Door } from './shared';

const HIDDEN = '••••••';
/** Shorter ones could be part of any word. */
const LEAST = 4;

/** As text, and as pages put it into an address. */
const inAllForms = (password: string) => [
  password,
  encodeURIComponent(password),
  encodeURI(password),
  new URLSearchParams([['', password]]).toString().slice(1),
];

export interface LoginBook {
  at(site: string): SavedLogin[];
  letAgents(id: string, may: boolean): unknown;
  secretOf(id: string): Secret;
}
type AskUser = (sessionId: string, site: string, name: string) => Promise<'yes' | 'no' | 'late'>;

export class AgentsDoor {
  private door: Door | null = null;
  /** Passwords that were filled in. Whatever a page does with them, agents don't get to see them. */
  private readonly used = new Set<string>();
  private readonly actions;

  constructor(
    private readonly browser: Browser,
    private readonly logins: LoginBook,
    private readonly askUser: AskUser
  ) {
    this.actions = actionsOn({
      ...browser.forAgents(),
      loginFor: (tab, session) => this.loginFor(tab, session),
      signIn: async (tab, id) => {
        const secret = logins.secretOf(id);
        this.used.add(secret.password);
        return browser.signIn(tab, secret);
      },
    });
  }

  open(configDir: string): void {
    this.door = openDoor(configDir, 'app', { ask: (action, args) => this.answer(action, args) });
    this.door.announce({ browser: 'Brandy Agents', own: true });
  }

  close(): void {
    this.door?.close();
  }

  async answer(action: string, args: ActionArgs) {
    if (action === 'knows') return { result: this.knows(String(args.url)) };
    if (!Object.hasOwn(this.actions, action)) return { error: 'That does not work here.' };
    try {
      if (action === 'look' && args.tab !== undefined && (await this.showsPassword(args.tab))) {
        throw new Told('The page shows a password of the user now, so there is no picture of it.');
      }
      return { result: this.clean(await this.actions[action](args)) };
    } catch (error) {
      if (!(error instanceof Told)) console.warn('[Brandy] browser', action, error);
      const text = error instanceof Error ? error.message : String(error);
      return { error: this.clean(error instanceof Told ? text : `That did not work: ${text}`) };
    }
  }

  /** Whether the user signs in to this site here, rather than in Chrome. */
  private knows(address: string): boolean {
    if (!URL.canParse(address)) return false;
    const site = new URL(address).origin;
    const other = site.includes('://www.')
      ? site.replace('://www.', '://')
      : site.replace('://', '://www.');
    return [site, other].some((each) => this.logins.at(each).length > 0 || this.browser.has(each));
  }

  private showsPassword(tab: number): Promise<boolean> {
    return this.used.size > 0 ? this.browser.showsPassword(tab) : Promise.resolve(false);
  }

  /** The id of a login that the agent may use here. The first time the user is asked. */
  private async loginFor(tab: number, session: string): Promise<string> {
    const site = this.browser.siteOf(tab);
    const [login] = this.logins.at(site);
    if (!login) {
      throw new Told(
        `The user has no saved login for ${site}. Ask them to sign in themselves in that tab. They can also save one there with the key button.`
      );
    }
    if (!login.forAgents) {
      const said = await this.askUser(session, site, login.name);
      if (said === 'late')
        throw new Told('The user was not there to say yes. Say what is waiting, and stop.');
      if (said === 'no')
        throw new Told('The user does not want you to sign in here. Do not ask again.');
      this.logins.letAgents(login.id, true);
    }
    return login.id;
  }

  private clean<T>(value: T): T {
    const parts = value as { data?: unknown };
    if (this.used.size === 0 || value === null || value === undefined) return value;
    // A picture is not text, and is left as it is.
    const { data, ...rest } =
      typeof value === 'object' && !Array.isArray(value) ? parts : { data: undefined };
    let text = JSON.stringify(data === undefined ? value : rest);
    for (const password of this.used) {
      if (password.length < LEAST) continue;
      for (const written of inAllForms(password)) {
        text = text.replaceAll(JSON.stringify(written).slice(1, -1), HIDDEN);
      }
    }
    const clean = JSON.parse(text);
    return data === undefined ? clean : { ...clean, data };
  }
}
