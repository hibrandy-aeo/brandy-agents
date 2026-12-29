import { useEffect } from 'react';
import { toastSuccess } from '../../../toasts';
import { useUpdates } from './updates';

/** Says once, in the first start of a new version, that the update worked. */
export function UpdatedNote() {
  const state = useUpdates();
  const version = state?.updatedFrom ? state.version : null;
  useEffect(() => {
    if (!version) return;
    void window.electron.brandy.updates.seen();
    toastSuccess({
      title: `This is version ${version}`,
      msg: 'See what is new in Settings, Updates.',
    });
  }, [version]);
  return null;
}
