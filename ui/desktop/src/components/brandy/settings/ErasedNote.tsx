import { useEffect, useState } from 'react';
import type { Erased } from '../../../brandy/api';
import { toastSuccess } from '../../../toasts';
import { Btn, Sheet } from '../ui';

/** Says after the restart whether the data that the user picked is really gone. */
export function ErasedNote() {
  const [left, setLeft] = useState<string[]>([]);
  useEffect(() => {
    window.electron.brandy.data.removed().then(
      (erased: Erased | null) => {
        if (!erased) return;
        if (erased.left.length > 0) setLeft(erased.left);
        else toastSuccess({ title: 'Your data is deleted' });
      },
      () => {}
    );
  }, []);

  if (left.length === 0) return null;
  const close = () => setLeft([]);
  return (
    <Sheet label="Not everything could be deleted" onClose={close}>
      <h2 className="b-h2">Not everything could be deleted</h2>
      <p className="b-sheet-p">
        Another program was using these. Close it, then choose “Delete my data” again.
      </p>
      <ul className="b-goes">
        {left.map((name) => (
          <li key={name} className="b-break">
            {name}
          </li>
        ))}
      </ul>
      <div className="b-act b-end">
        <Btn look="primary" data-first onClick={close}>
          Continue
        </Btn>
      </div>
    </Sheet>
  );
}
