import type { Drive, ModelStorage } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, gb, Spark } from '../ui';
import { drivesOf, roomAt } from './place';

const share = (bytes: number, total: number) => `${Math.min(100, (100 * bytes) / total)}%`;

export function SpaceMeter({ free, total, own }: { free: number; total: number; own: number }) {
  return (
    <span className="b-meter" aria-hidden="true">
      <i style={{ width: share(Math.max(0, total - free), total) }} />
      {own > 0 && <u style={{ width: `max(3px, ${share(own, total)})` }} />}
    </span>
  );
}

/** Drives with their free space. Only the ones with enough room can be picked. */
export function DrivePicker({
  storage,
  size,
  picked,
  onPick,
}: {
  storage: ModelStorage;
  /** Bytes of the model that is about to come, or 0 when the models only move. */
  size: number;
  picked: Drive | null;
  onPick: (drive: Drive) => void;
}) {
  const drives = drivesOf(storage);
  const custom = picked && !drives.some((drive) => drive.dir === picked.dir) ? [picked] : [];

  const chooseFolder = async () => {
    const { brandy } = window.electron;
    const folder = await brandy.chooseFolder('Where should models be saved?', picked?.dir);
    if (!folder) return;
    try {
      const drive = await brandy.models.look(folder);
      if (drive) onPick(drive);
    } catch (error) {
      toastError({ title: 'Models can’t go there', msg: errorMessage(error) });
    }
  };

  return (
    <>
      <div className="b-drives" role="radiogroup" aria-label="Where models are saved">
        {[...drives, ...custom].map((drive) => {
          const need = roomAt(storage, drive, size);
          const here = !size && drive.dir === storage.dir;
          const fits = !here && drive.free >= need;
          const own = custom.includes(drive);
          return (
            <label key={drive.dir} className={`b-drive b-choice ${fits ? '' : 'b-no'}`}>
              <input
                type="radio"
                className="b-radio"
                name="drive"
                checked={fits && picked?.dir === drive.dir}
                disabled={!fits}
                onChange={() => onPick(drive)}
              />
              <span className="b-d-b">
                <span className="b-d-n">
                  <b className="b-break">{own ? drive.dir : drive.name}</b>
                  <span>{gb(drive.free)} free</span>
                </span>
                <SpaceMeter free={drive.free} total={drive.total} own={fits ? need : 0} />
                {here && <small>Your models are here now.</small>}
                {!here && !fits && (
                  <small>
                    <Spark />
                    Not enough room. This needs {gb(need)}.
                  </small>
                )}
              </span>
            </label>
          );
        })}
      </div>
      <Btn icon="folder" className="b-pickfolder" onClick={() => void chooseFolder()}>
        Choose a folder
      </Btn>
    </>
  );
}

/** The best place to suggest: where the models are, else the drive with the most room. */
export function suggestDrive(storage: ModelStorage, size: number): Drive | null {
  const fitting = drivesOf(storage).filter(
    (drive) => drive.free >= roomAt(storage, drive, size) && (size > 0 || drive.dir !== storage.dir)
  );
  const now = fitting.find((drive) => drive.dir === storage.dir);
  const held = storage.used > storage.unfinished;
  if (now && held) return now;
  return [...fitting].sort((a, b) => b.free - a.free)[0] ?? null;
}
