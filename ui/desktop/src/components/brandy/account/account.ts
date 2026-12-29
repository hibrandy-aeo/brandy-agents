import type { AccountNeed, AccountState } from '../../../brandy/api';
import { live } from '../live';
import { isAnyBusy } from '../threads/status';
import { isRunning } from '../workflows/store';

const { account } = window.electron.brandy;

/** Null until we know whether people can have an account yet. */
const known = live<AccountState | null>(null, (set) => {
  void account.look().then(set);
  return account.onChange(set);
});
export const useAccount = known.useValue;

export interface Question {
  need: AccountNeed;
  title: string;
  text: string;
  /** The way past it. The settings have none. */
  skip?: string;
  onDone: (signedIn: boolean) => void;
}

export const WELCOME: Pick<Question, 'need' | 'title' | 'text' | 'skip'> = {
  need: 'account',
  title: 'Create your free Brandy account',
  text: 'One account for this app and hibrandy.com. Your chats, files and keys stay on this computer.',
  skip: 'Skip for now',
};

const asked = live<Question | null>(null, () => () => {});
export const useQuestion = asked.useValue;

const ask = (question: Omit<Question, 'onDone'>): Promise<boolean> =>
  new Promise((resolve) =>
    asked.set({
      ...question,
      onDone: (signedIn) => {
        asked.set(null);
        resolve(signedIn);
      },
    })
  );

/**
 * For steps that give agents new reach or store a password. True when the user may go on, which is
 * always so while there are no accounts yet.
 */
export async function needAccount(why: string): Promise<boolean> {
  const state = await account.look();
  if (!state.open || state.confirmed) return true;
  const signedIn = state.step === 'in';
  return ask({
    need: '2fa',
    title: signedIn ? 'Confirm that it’s you' : 'Create your free Brandy account',
    text: signedIn
      ? `${why} Use your passkey or the code from your authenticator app. This computer remembers it for a week.`
      : `${why} An account with a passkey or an authenticator app makes sure that only you can do this.`,
    skip: 'Not now',
  });
}

const WELCOMED = 'brandy-account-welcomed';
export const wasWelcomed = () => localStorage.getItem(WELCOMED) === 'yes';
export const rememberWelcome = () => localStorage.setItem(WELCOMED, 'yes');

const COUNT = 'brandy-questions-done';
const NEXT = 'brandy-account-ask-at';
const FIRST_ASK = 3;
const LAST_ASK = 25;

/** The next step of a workflow has begun by then. */
const REST_MS = 5000;

const numberIn = (key: string, otherwise: number) => Number(localStorage.getItem(key) ?? otherwise);

/**
 * People know what the app is worth to them after a few answers, so that is when it asks again.
 * Never in the middle of a job: then the next answer is soon enough.
 */
export async function countQuestion(sessionId: string): Promise<void> {
  const count = numberIn(COUNT, 0) + 1;
  localStorage.setItem(COUNT, String(count));
  const next = numberIn(NEXT, FIRST_ASK);
  if (count < next || next > LAST_ASK) return;
  await new Promise((resolve) => setTimeout(resolve, REST_MS));
  if (document.querySelector('.b-over') || isAnyBusy() || (await isRunning(sessionId))) return;
  const state = await account.look();
  if (!state.open || state.step !== 'out') return;
  localStorage.setItem(NEXT, String(next < LAST_ASK ? LAST_ASK : LAST_ASK + 1));
  void ask(WELCOME);
}
