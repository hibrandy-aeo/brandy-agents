import { useState } from 'react';
import { percentOf } from '../models/progress';
import { Icon } from '../ui';
import { stepOf, useUpdates, type Step } from './updates';
import { UpdateSheet } from './UpdateSheet';

const TITLES: Record<Step, string> = {
  new: 'Update available',
  coming: 'Getting the update',
  stopped: 'The update stopped',
  ready: 'Restart to update',
  failed: 'Not updated',
};

/** In the sidebar, only while there is a newer version. */
export function UpdateRow() {
  const state = useUpdates();
  const [open, setOpen] = useState(false);
  const step = state && stepOf(state);
  if (!step) return null;

  const { next, coming, failed } = state;
  const percent = next && step === 'coming' ? percentOf({ progress: coming, size: next.size }) : 0;
  return (
    <>
      <button type="button" className="b-update" title={TITLES[step]} onClick={() => setOpen(true)}>
        <Icon name={step === 'ready' ? 'refresh' : 'download'} />
        <span>
          <b>{TITLES[step]}</b>
          <small>
            {step === 'coming' ? `${percent}% of version` : 'Version'} {next?.version ?? failed}
          </small>
        </span>
        {step === 'coming' && <i style={{ width: `${percent}%` }} />}
      </button>
      {open && <UpdateSheet state={state} onClose={() => setOpen(false)} />}
    </>
  );
}
