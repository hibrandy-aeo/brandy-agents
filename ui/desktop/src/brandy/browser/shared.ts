/**
 * The code that the browser of the app has in common with the Chrome extension: how a page is read,
 * and how agents click and type in it.
 */
// @ts-expect-error -- plain JavaScript that Chrome loads as it is
import { actionsOn as untypedActionsOn } from '../../../../../brandy/chrome-extension/src/actions.js';
// @ts-expect-error -- see above
import * as session from '../../../../../brandy/chrome-extension/src/page-session.js';
import pageCode from '../../../../../brandy/chrome-extension/src/page.js?raw';
// @ts-expect-error -- plain JavaScript of the tools program
import { openDoor as untypedOpenDoor } from '../../../../../brandy/marketing-tools/src/chrome/host.js';

export { pageCode };

type Params = Record<string, unknown>;

/** How the shared code reaches one page. */
export interface Line {
  attach(): Promise<void>;
  detach(): Promise<void>;
  send(method: string, params: Params, sessionId?: string): Promise<unknown>;
  code(): Promise<string>;
}

export interface PageSession {
  notes: string[];
  run<T>(work: () => Promise<T>): Promise<T>;
  detach(): Promise<void>;
  reset(): void;
  onEvent(sessionId: string | undefined, method: string, params: Params): void;
}

export interface AgentTab {
  session: string;
  shared: boolean;
  url: string;
  title: string;
}

/** The tabs that agents know of. All others stay unknown to them. */
export interface AgentTabs {
  NOT_YOURS: string;
  all(): Promise<(AgentTab & { id: number })[]>;
  get(id: number): Promise<AgentTab | undefined>;
  page(id: number): PageSession;
  note(id: number, facts: Partial<AgentTab>): void;
  open(session: string): Promise<number>;
  openNext(from: number, url: string): Promise<void>;
  close(id: number): Promise<void>;
  during<T>(id: number, work: () => Promise<T>): Promise<T & { opened: number[] }>;
  /** Only the browser of the app has saved logins. Gives the id of one that may be used. */
  loginFor?(id: number, session: string): Promise<string>;
  signIn?(id: number, login: string): Promise<string>;
}

export type ActionArgs = { tab?: number; session: string } & Params;
export type Actions = Record<string, (args: ActionArgs) => Promise<unknown>>;

export interface Door {
  close(): void;
  announce(facts: Params): void;
}
type Answer = { result: unknown } | { error: string };

export const actionsOn: (tabs: AgentTabs) => Actions = untypedActionsOn;
export const openDoor: (
  configDir: string,
  record: string,
  on: { ask: (action: string, args: ActionArgs) => Promise<Answer> }
) => Door = untypedOpenDoor;
export const PageSessionOf: new (line: Line) => PageSession = session.PageSession;
/** Something the agent can act on, said in plain words. */
export const Told: new (message: string) => Error = session.Told;
