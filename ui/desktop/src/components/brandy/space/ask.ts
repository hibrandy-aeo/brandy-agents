import { useEffect, useRef } from 'react';
import { live } from '../live';
import { showTab } from './panel';

/** A wish from another part of the app, kept until the screen that can fulfil it is there. */
function wish<T>() {
  const open = live<T | null>(null, () => () => {});

  /** `ready` is false while this screen is behind another one that should answer. */
  const useWish = (ready: boolean, fulfil: (wanted: T) => void) => {
    const wanted = open.useValue();
    const latest = useRef(fulfil);
    latest.current = fulfil;
    useEffect(() => {
      if (!ready || wanted === null) return;
      open.set(null);
      latest.current(wanted);
    }, [ready, wanted]);
  };

  return [open.set, useWish] as const;
}

/** Puts a text into the message box, for the user to finish. */
export const [suggestText, useSuggestedText] = wish<string>();

const [wantSchedule, useScheduleWish] = wish<true>();
export { useScheduleWish };

export function askForSchedule(): void {
  showTab('scheduled');
  wantSchedule(true);
}
