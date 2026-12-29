import { useEffect, useState } from 'react';
import type { Drive, ModelStorage, MoveProgress } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, gb, Problem, Sheet } from '../ui';
import { DrivePicker, suggestDrive } from './DrivePicker';
import type { Wanted } from './downloads';
import { driveLabel, fetchModelTo, heldBytes, liveAt } from './place';

type State =
  | { step: 'choose'; error?: string }
  | { step: 'moving'; progress: MoveProgress | null }
  | { step: 'restart' }
  | { step: 'left'; folders: string[] };

const REASONS: Record<string, string> = {
  NO_SPACE: 'That drive filled up. Your models are still where they were.',
  CANCELLED: 'Stopped. Your models are still where they were.',
};

const reason = (error: unknown): string => {
  const text = errorMessage(error);
  const known = Object.keys(REASONS).find((code) => text.includes(code));
  return known
    ? REASONS[known]
    : `That did not work. Your models are still where they were. ${text}`;
};

/** Asks where models should live, moves the ones that are here, then fetches the new one. */
export function PlaceSheet({
  storage,
  wanted,
  onStarted,
  onClose,
}: {
  storage: ModelStorage;
  wanted?: Wanted;
  onStarted?: () => void;
  onClose: () => void;
}) {
  const size = wanted?.size ?? 0;
  const [picked, setPicked] = useState<Drive | null>(() => suggestDrive(storage, size));
  const [state, setState] = useState<State>({ step: 'choose' });
  const [stopping, setStopping] = useState(false);
  const held = heldBytes(storage);
  const moves = !!picked && picked.dir !== storage.dir && held > 0;
  const title = wanted ? `Where should ${wanted.name} go?` : 'Move your models';

  useEffect(
    () =>
      window.electron.brandy.models.onMoveProgress((progress) =>
        setState((now) => (now.step === 'moving' ? { step: 'moving', progress } : now))
      ),
    []
  );

  const go = async () => {
    setStopping(false);
    setState({ step: 'moving', progress: null });
    try {
      const { dir } = picked!;
      const { restart, leftBehind } = await (wanted ? fetchModelTo(dir, wanted) : liveAt(dir));
      if (restart) {
        setState({ step: 'restart' });
        return;
      }
      onStarted?.();
      if (leftBehind.length > 0) setState({ step: 'left', folders: leftBehind });
      else onClose();
    } catch (e) {
      setState({ step: 'choose', error: reason(e) });
    }
  };

  if (state.step === 'restart') {
    return (
      <Sheet label="Restart to finish" onClose={onClose}>
        <h2 className="b-h2">Restart to finish</h2>
        <p className="b-sheet-p">
          Brandy Agents uses the new folder after a restart.
          {wanted && ` ${wanted.name} starts downloading right after.`}
        </p>
        <div className="b-act b-end">
          <Btn onClick={onClose}>Later</Btn>
          <Btn look="primary" data-first onClick={() => window.electron.restartApp()}>
            Restart now
          </Btn>
        </div>
      </Sheet>
    );
  }

  if (state.step === 'left') {
    return (
      <Sheet label="Your models moved" onClose={onClose}>
        <h2 className="b-h2">Your models moved</h2>
        <p className="b-sheet-p">
          The old copies could not be deleted, because another program has them open. You can delete
          them yourself:
        </p>
        {state.folders.map((folder) => (
          <p key={folder} className="b-path">
            {folder}
          </p>
        ))}
        <div className="b-act b-end">
          <Btn look="primary" data-first onClick={onClose}>
            Done
          </Btn>
        </div>
      </Sheet>
    );
  }

  if (state.step === 'moving') {
    const { progress } = state;
    const share = progress?.total ? (100 * progress.copied) / progress.total : 0;
    return (
      <Sheet label={title} onClose={() => {}}>
        <h2 className="b-h2">
          {moves ? `Moving your models to ${picked!.name}` : 'Getting ready'}
        </h2>
        <p className="b-sheet-p" role="status">
          {progress ? `${gb(progress.copied)} of ${gb(progress.total)}` : 'One moment'}
        </p>
        <div className="b-meter b-tall">
          <i className="b-go" style={{ width: `${share}%` }} />
        </div>
        {moves && (
          <div className="b-act b-end">
            <Btn
              disabled={stopping}
              onClick={() => {
                setStopping(true);
                void window.electron.brandy.models.cancelMove();
              }}
            >
              {stopping ? 'Stopping…' : 'Stop'}
            </Btn>
          </div>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet label={title} onClose={onClose}>
      <h2 className="b-h2">{title}</h2>
      <p className="b-sheet-p b-tight">
        {wanted ? `It is ${gb(size)}.` : `${gb(held)} moves to the drive you pick.`}
      </p>
      {state.error && <Problem>{state.error}</Problem>}
      <DrivePicker storage={storage} size={size} picked={picked} onPick={setPicked} />
      {wanted && moves && (
        <p className="b-note">Your other models move there too, so they stay together.</p>
      )}
      <div className="b-act">
        <Btn onClick={onClose}>Cancel</Btn>
        <span className="b-grow" />
        <Btn look="primary" disabled={!picked} onClick={() => void go()}>
          {!picked
            ? 'Pick a drive'
            : wanted
              ? `Download to ${driveLabel(picked.name)}`
              : `Move to ${driveLabel(picked.name)}`}
        </Btn>
      </div>
    </Sheet>
  );
}
