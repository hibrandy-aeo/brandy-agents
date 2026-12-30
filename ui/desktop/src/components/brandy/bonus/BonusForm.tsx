import { useState } from 'react';
import { toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Field, Problem } from '../ui';
import { joined } from './bonus';
import { addPack, IN_THE_PACK } from './pack';

const { mailingList, openPrivacyNote } = window.electron.brandy;

export const BONUS_TITLE = 'Get the bonus pack';

/** The pack for an email address. Everything else in the app works without it. */
export function BonusForm({ skip, onDone }: { skip?: string; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const join = async () => {
    if (!agreed) {
      setProblem('Tick the box to get the pack. Without it we don’t take your email.');
      return;
    }
    setProblem('');
    setBusy(true);
    try {
      const address = await mailingList.join(email);
      await addPack();
      joined(address);
      toastSuccess({
        title: 'Your bonus pack is here',
        msg: `${IN_THE_PACK}. Look under Workflows and Plugins.`,
      });
      onDone();
    } catch (e) {
      setProblem(errorMessage(e, 'The pack was not added. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="b-bonus"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void join();
      }}
    >
      {/* The settings have a title of their own. */}
      {skip && <h2 className="b-h2">{BONUS_TITLE}</h2>}
      <p className="b-sheet-p">
        {IN_THE_PACK}, in your app right away if you say yes to our emails.
      </p>
      <div className="b-form">
        <Field label="Email">
          <input
            className="b-input"
            type="email"
            data-first
            autoComplete="email"
            spellCheck={false}
            value={email}
            placeholder="name@example.com"
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <label className="b-check">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          <span>
            Send me tips and news from Brandy by email
            <small>No spam. Unsubscribe anytime.</small>
          </span>
        </label>
      </div>
      <div aria-live="polite">{problem && <Problem>{problem}</Problem>}</div>
      <div className="b-act b-end">
        <button type="button" className="b-link" onClick={() => void openPrivacyNote()}>
          Privacy note
        </button>
        <span className="b-grow" />
        {skip && <Btn onClick={onDone}>{skip}</Btn>}
        <Btn look="primary" type="submit" disabled={busy || !email.trim()}>
          {busy ? 'Adding…' : BONUS_TITLE}
        </Btn>
      </div>
    </form>
  );
}
