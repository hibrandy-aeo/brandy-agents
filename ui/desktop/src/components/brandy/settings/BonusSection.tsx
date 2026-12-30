import { useState } from 'react';
import { toastError, toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { joined, useMember } from '../bonus/bonus';
import { BonusForm } from '../bonus/BonusForm';
import { addPack, IN_THE_PACK } from '../bonus/pack';
import { Btn } from '../ui';
import { Row, Rows } from './rows';

export function BonusSection() {
  const email = useMember();
  const [busy, setBusy] = useState(false);

  if (email === null) return null;
  if (!email) {
    return (
      <section className="b-bonusbox">
        <BonusForm onDone={() => {}} />
      </section>
    );
  }

  const attempt = async (work: () => Promise<void>, title: string) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toastError({ title, msg: errorMessage(e, 'Try again in a moment.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Rows>
      <Row title={IN_THE_PACK} help="They are yours to change. This brings back what you deleted.">
        <Btn
          disabled={busy}
          onClick={() =>
            void attempt(async () => {
              await addPack();
              toastSuccess({ title: 'The bonus pack is complete again' });
            }, 'The pack was not added')
          }
        >
          Add again
        </Btn>
      </Row>
      <Row title="Tips and news by email" help={`Sent to ${email}. The pack stays if you stop.`}>
        <Btn
          disabled={busy}
          onClick={() =>
            void attempt(async () => {
              await window.electron.brandy.mailingList.leave();
              joined('');
              toastSuccess({
                title: 'No more emails',
                msg: 'Your address is deleted from our list.',
              });
            }, 'Your address is still on our list')
          }
        >
          Stop emails
        </Btn>
      </Row>
    </Rows>
  );
}
