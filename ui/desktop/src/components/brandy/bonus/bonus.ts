import { live } from '../live';
import { isAnyBusy } from '../threads/status';
import { isRunning } from '../workflows/store';

const { mailingList } = window.electron.brandy;

/** The address on our mailing list, '' without one, and null until that is known. */
const member = live<string | null>(null, (set) => {
  void mailingList.email().then(set);
  return () => {};
});
export const useMember = member.useValue;
export const joined = (email: string) => member.set(email);

const offer = live(false, () => () => {});
export const useOffer = offer.useValue;
export const offerBonus = () => offer.set(true);
export const closeOffer = () => offer.set(false);

const OFFERED = 'brandy-bonus-offered';
export const wasOffered = () => localStorage.getItem(OFFERED) === 'yes';
export const rememberOffer = () => localStorage.setItem(OFFERED, 'yes');

const COUNT = 'brandy-bonus-answers';
const OFFER_AT = 3;

/** The next step of a workflow has begun by then. */
const REST_MS = 5000;

/**
 * People know what the app is worth to them after a few answers, so that is when it offers the
 * pack once more. Never in the middle of a job: then the next answer is soon enough.
 */
export async function countAnswer(sessionId: string): Promise<void> {
  const count = Number(localStorage.getItem(COUNT) ?? 0) + 1;
  if (count > OFFER_AT) return;
  if (count < OFFER_AT) return localStorage.setItem(COUNT, String(count));
  await new Promise((resolve) => setTimeout(resolve, REST_MS));
  if (document.querySelector('.b-over') || isAnyBusy() || (await isRunning(sessionId))) return;
  localStorage.setItem(COUNT, String(count));
  if (!(await mailingList.email())) offerBonus();
}
