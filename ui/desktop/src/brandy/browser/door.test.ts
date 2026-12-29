import { beforeEach, expect, it, vi } from 'vitest';
import type { SavedLogin } from '../api';
import type { Browser } from './browser';
import { AgentsDoor, type LoginBook } from './door';

const SITE = 'https://desk.harborcoffee.example';
const PASSWORD = 'Harbor-"Test"-9!';

let saved: SavedLogin[];
let said: 'yes' | 'no' | 'late';
const ask = vi.fn(async () => said);
const signIn = vi.fn(async () => 'Filled in the saved login of mia.');
let shows = false;
let inPage: unknown;

function door() {
  const browser = {
    siteOf: () => SITE,
    has: (site: string) => site === 'https://open.example.com',
    signIn,
    showsPassword: async () => shows,
    forAgents: () => ({
      NOT_YOURS: 'Not yours.',
      all: async () => [],
      get: async () => ({ url: `${SITE}/login`, title: 'Sign in', session: 's1', shared: false }),
      page: () =>
        new Proxy(
          { notes: [], run: (work: () => unknown) => work() },
          {
            get: (all, key) =>
              key in all || key === 'then' ? Reflect.get(all, key) : async () => inPage,
          }
        ),
      note: () => {},
      open: async () => 1,
      openNext: async () => {},
      close: async () => {},
      during: async (_id: number, work: () => Promise<object>) => ({
        ...(await work()),
        opened: [],
      }),
    }),
  } as unknown as Browser;
  const logins: LoginBook = {
    at: (site) => (site === SITE ? saved : []),
    letAgents: (id, may) => {
      saved = saved.map((login) => (login.id === id ? { ...login, forAgents: may } : login));
    },
    secretOf: () => ({ site: SITE, name: 'mia', password: PASSWORD }),
  };
  return new AgentsDoor(browser, logins, ask);
}

beforeEach(() => {
  vi.clearAllMocks();
  saved = [{ id: 'l1', site: SITE, name: 'mia', forAgents: false } as SavedLogin];
  said = 'yes';
  shows = false;
  inPage = { url: `${SITE}/login`, title: 'Sign in', text: '' };
});

it('knows the sites that the user signs in to here', async () => {
  const knows = async (url: string) =>
    (await door().answer('knows', { url, session: 's1' })).result;
  expect(await knows(`${SITE}/login`)).toBe(true);
  expect(await knows('https://www.open.example.com/')).toBe(true);
  expect(await knows('https://other.example.com/')).toBe(false);
  expect(await knows('about:blank')).toBe(false);
});

it('asks before an agent signs in for the first time, and only then', async () => {
  const mine = door();
  await mine.answer('sign_in', { tab: 1, session: 's1' });
  await mine.answer('sign_in', { tab: 1, session: 's1' });
  expect(ask).toHaveBeenCalledTimes(1);
  expect(ask).toHaveBeenCalledWith('s1', SITE, 'mia');
  expect(signIn).toHaveBeenCalledTimes(2);
});

it('fills nothing in after a no, or while nobody is there', async () => {
  for (said of ['no', 'late'] as const) {
    expect((await door().answer('sign_in', { tab: 1, session: 's1' })).error).toBeTruthy();
  }
  expect(signIn).not.toHaveBeenCalled();
  expect(saved[0].forAgents).toBe(false);
});

it('sends the user to the page when no login is saved for the site', async () => {
  saved = [];
  const { error } = await door().answer('sign_in', { tab: 1, session: 's1' });
  expect(error).toContain('no saved login');
  expect(ask).not.toHaveBeenCalled();
});

it('never gives a password that was filled in to an agent', async () => {
  const mine = door();
  await mine.answer('sign_in', { tab: 1, session: 's1' });
  inPage = { url: `${SITE}/?p=x`, title: 'Oops', text: `You typed ${PASSWORD} here` };
  const answer = await mine.answer('read', { tab: 1, session: 's1' });
  expect(JSON.stringify(answer)).not.toContain('Harbor-');
  inPage = `${SITE}/?a=${encodeURIComponent(PASSWORD)}&b=${new URLSearchParams([['', PASSWORD]])}`;
  expect(JSON.stringify(await mine.answer('read', { tab: 1, session: 's1' }))).not.toContain(
    'Harbor-'
  );
  shows = true;
  expect((await mine.answer('look', { tab: 1, session: 's1' })).error).toContain(
    'shows a password'
  );
});
