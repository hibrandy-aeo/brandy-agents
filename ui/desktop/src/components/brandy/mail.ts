import { live } from './live';

/** The people behind the app. Their mail opens in the user's own program, so nothing leaves unseen. */
export const HELP = 'hello@brandilite.com';
export const SUBJECT = 'Support Inquiry for Brandy Agents';

/** Windows does not open a longer address. */
const LONGEST = 2000;

/** What does not fit is left out at the end of the text. */
export function mailTo(text: string): string {
  const start = `mailto:${HELP}?subject=${encodeURIComponent(SUBJECT)}`;
  const whole = `${start}&body=${encodeURIComponent(text)}`;
  if (whole.length <= LONGEST) return whole;

  const letters = [...text];
  const cut = (length: number) =>
    `${start}&body=${encodeURIComponent(`${letters.slice(0, length).join('')} [...]`)}`;
  let [fits, tooLong] = [0, letters.length];
  while (tooLong - fits > 1) {
    const half = Math.floor((fits + tooLong) / 2);
    if (cut(half).length <= LONGEST) fits = half;
    else tooLong = half;
  }
  return cut(fits);
}

export const TOPICS = ['Something is wrong', 'An idea', 'A question'] as const;
export type Topic = (typeof TOPICS)[number];

export interface Letter {
  topic: Topic;
  /** What the app adds under the user's words. The user sees it before anything is sent. */
  details?: string;
}

const letter = live<Letter | null>(null, () => () => {});
export const useLetter = letter.useValue;

/** Opens the window for writing to the people behind the app. */
export const writeToUs = (topic: Topic = TOPICS[0], details?: string) =>
  letter.set({ topic, details });
export const stopWriting = () => letter.set(null);
