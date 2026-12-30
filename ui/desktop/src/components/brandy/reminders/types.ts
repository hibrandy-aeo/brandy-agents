export type Repeat = 'day' | 'weekday' | 'week' | 'month';

export interface Reminder {
  id: string;
  /** What the user wants to be reminded of, in their words. */
  text: string;
  at: number;
  repeat?: Repeat;
  /** The brand or project whose main chat asks. */
  place: string;
  /** The thread it is about. */
  thread?: string;
  createdAt: number;
  /** The time of which the user was told, so that they hear about each only once. */
  told?: number;
  doneAt?: number;
}
