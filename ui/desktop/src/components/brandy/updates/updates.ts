import type { UpdateState } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { live } from '../live';

const state = live<UpdateState | null>(null, (set) => {
  void window.electron.brandy.updates.state().then(set);
  return window.electron.brandy.updates.onChange(set);
});

export const useUpdates = state.useValue;

/** What there is to do about a newer version, or null when there is nothing. */
export type Step = 'failed' | 'ready' | 'coming' | 'stopped' | 'new';

export function stepOf({ failed, ready, coming, next }: UpdateState): Step | null {
  if (failed) return 'failed';
  if (!next) return null;
  if (ready) return 'ready';
  if (coming?.status === 'running') return 'coming';
  return coming ? 'stopped' : 'new';
}

export const getUpdate = () =>
  window.electron.brandy.updates.fetch().catch((error) => {
    toastError({ title: 'The update did not start', msg: errorMessage(error) });
  });
