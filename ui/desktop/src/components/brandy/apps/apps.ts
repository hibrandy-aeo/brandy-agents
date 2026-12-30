import type { AppPartsState } from '../../../brandy/api';
import { live } from '../live';

/** Whether the overview of the places where Brandy works is on screen. */
export const appsOpen = live(false, () => () => {});

export const openApps = () => appsOpen.set(true);

const apps = live<AppPartsState | null>(null, (set) => {
  void window.electron.brandy.apps.state().then(set);
  return window.electron.brandy.apps.onChange(set);
});

export const useApps = apps.useValue;
