import { useEffect } from 'react';
import { hiddenSessions } from '../../../acp/sessions';
import { onThreadFinished } from '../threads/status';
import { Sheet } from '../ui';
import { readThreadNotes } from '../workflows/store';
import { closeOffer, countAnswer, useOffer } from './bonus';
import { BONUS_TITLE, BonusForm } from './BonusForm';

/** Offers the bonus pack where somebody asks for it, and once after a few answers. */
export function BonusHost() {
  const offered = useOffer();

  useEffect(
    () =>
      onThreadFinished((id) => {
        if (hiddenSessions.has(id)) return;
        void readThreadNotes().then((notes) => {
          if (!notes[id]?.lead) void countAnswer(id);
        });
      }),
    []
  );

  if (!offered) return null;
  return (
    <Sheet label={BONUS_TITLE} onClose={closeOffer}>
      <BonusForm skip="Not now" onDone={closeOffer} />
    </Sheet>
  );
}
