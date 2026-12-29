import { useEffect } from 'react';
import { hiddenSessions } from '../../../acp/sessions';
import { onThreadFinished } from '../threads/status';
import { Sheet } from '../ui';
import { readThreadNotes } from '../workflows/store';
import { countQuestion, useQuestion } from './account';
import { AccountForm } from './AccountForm';

const { account } = window.electron.brandy;

/** Asks for the Brandy account where a step needs one, and once more after a few questions. */
export function AccountHost() {
  const question = useQuestion();

  useEffect(
    () =>
      onThreadFinished((id) => {
        if (hiddenSessions.has(id)) return;
        void readThreadNotes().then((notes) => {
          if (!notes[id]?.lead) void countQuestion(id);
        });
      }),
    []
  );

  if (!question) return null;
  const close = () => {
    void account.cancel();
    question.onDone(false);
  };
  return (
    <Sheet label={question.title} onClose={close}>
      <AccountForm {...question} />
    </Sheet>
  );
}
