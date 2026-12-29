import { useState } from 'react';
import type { UpdateState } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { percentOf, progressLine, whyStopped } from '../models/progress';
import { Btn, gb, Problem, Sheet } from '../ui';
import { NewsList } from './NewsList';
import { getUpdate, stepOf } from './updates';

/** Everything about a newer version in one place, from what is new to putting it in. */
export function UpdateSheet({ state, onClose }: { state: UpdateState; onClose: () => void }) {
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState('');
  const { next, coming, needs, failed } = state;
  const step = stepOf(state);

  const install = async () => {
    setInstalling(true);
    setError('');
    try {
      await window.electron.brandy.updates.install();
    } catch (e) {
      setError(errorMessage(e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
      setInstalling(false);
    }
  };

  if (step === 'failed') {
    return (
      <Sheet label="The update was not installed" onClose={onClose}>
        <h2 className="b-h2">The update was not installed</h2>
        <p className="b-sheet-p">
          You still have version {state.version}, and all your data is here. Try again, or open the
          file of version {failed} yourself.
        </p>
        <div className="b-act b-end">
          <Btn onClick={() => void window.electron.brandy.updates.reveal()}>Show the file</Btn>
          <Btn
            look="primary"
            data-first
            onClick={() =>
              void window.electron.brandy.updates
                .seen()
                .then(() => window.electron.brandy.updates.look())
            }
          >
            Try again
          </Btn>
        </div>
      </Sheet>
    );
  }
  if (!next || !step) return null;

  const progress = { progress: coming, size: next.size };
  return (
    <Sheet label="Update" onClose={installing ? () => {} : onClose}>
      <h2 className="b-h2">
        Version {next.version} is {step === 'ready' ? 'ready' : 'available'}
      </h2>
      {step === 'ready' && (
        <p className="b-sheet-p">
          The app closes, updates and opens again. That takes about a minute, and jobs that are
          running stop.
        </p>
      )}
      <div className="b-sheet-scroll">
        <NewsList news={next.news} />
      </div>
      {step === 'coming' && (
        <div className="b-update-go">
          <span
            className="b-meter"
            role="progressbar"
            aria-label={`Version ${next.version}`}
            aria-valuenow={percentOf(progress)}
          >
            <i className="b-go" style={{ width: `${percentOf(progress)}%` }} />
          </span>
          <p className="b-dim">{progressLine(progress)}. You can go on working.</p>
        </div>
      )}
      {step === 'stopped' && (
        <Problem>
          {coming?.status === 'full'
            ? 'The drive ran out of room.'
            : whyStopped({ error: coming?.error })}
        </Problem>
      )}
      {needs !== null && (
        <Problem>The update needs {gb(needs)} of free room. Make some and try again.</Problem>
      )}
      {error && <Problem>{error}</Problem>}
      <div className="b-act b-end">
        {step === 'coming' ? (
          <>
            <Btn onClick={() => void window.electron.brandy.updates.stop()}>Stop</Btn>
            <Btn look="primary" data-first onClick={onClose}>
              Go on working
            </Btn>
          </>
        ) : (
          <>
            <Btn disabled={installing} onClick={onClose}>
              Later
            </Btn>
            {step === 'ready' ? (
              <Btn look="primary" data-first disabled={installing} onClick={() => void install()}>
                {installing ? 'Updating…' : 'Restart and update'}
              </Btn>
            ) : (
              <Btn look="primary" data-first onClick={() => void getUpdate()}>
                {step === 'stopped' ? 'Try again' : `Get the update (${gb(next.size)})`}
              </Btn>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
