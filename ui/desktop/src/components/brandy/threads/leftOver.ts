import type { ThreadNote } from './types';

/** Each start of the app has its own, which tells the work of this one from what an earlier one left. */
export const thisRun = () => String(window.appConfig?.get('BRANDY_RUN') ?? '');

/** It worked or waited for its turn when the app was closed. */
export const isLeftOver = (note: ThreadNote | undefined): boolean =>
  !!note && !note.resolved && (note.run ? note.run !== thisRun() : !!note.task);

export const LEFT_OVER = 'Stopped when the app was closed';

export const WAITS_FOR_THREAD = 'Waits for an answer from another thread';

export const GO_ON =
  'The app was closed while you worked on this. Look at what is done already, then finish the rest.';
