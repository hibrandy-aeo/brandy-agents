import { useState } from 'react';
import type { AccountProblem } from '../../../brandy/api';
import { Btn, Problem } from '../ui';
import { useAccount, type Question } from './account';

const { account } = window.electron.brandy;

export const PROBLEMS: Record<AccountProblem, string> = {
  declined: 'You closed the page before you were signed in.',
  'too-late': 'The page waited for ten minutes and then stopped. Start again.',
  ended: 'Your sign-in has ended. Sign in again.',
  unreachable: 'hibrandy.com can’t be reached right now. Try again in a moment.',
};

export function AccountForm({ need, title, text, skip, onDone }: Question) {
  const state = useAccount();
  const [tips, setTips] = useState(false);
  const [problem, setProblem] = useState('');
  const connecting = state?.step === 'connecting';
  const [offline, setOffline] = useState(false);

  const go = async () => {
    setProblem('');
    setOffline(false);
    const next = await account.connect(need);
    if (next.step !== 'in') {
      setProblem(next.problem ? PROBLEMS[next.problem] : '');
      setOffline(next.problem === 'unreachable');
      return;
    }
    if (tips && !next.updates) await account.setUpdates(true).catch(() => {});
    if (need === '2fa' && !next.confirmed) {
      setProblem('Add a passkey or an authenticator app to your account, then try again.');
      return;
    }
    onDone(true);
  };

  return (
    <div className="b-account">
      <h2 className="b-h2">{title}</h2>
      <p className="b-sheet-p">
        {connecting
          ? 'Your browser is open. Finish there, then come back to the app. If the page does not load, open it again.'
          : text}
      </p>
      {state?.step === 'out' && (
        <label className="b-check">
          <input type="checkbox" checked={tips} onChange={(e) => setTips(e.target.checked)} />
          <span>
            Send me tips and updates
            <small>No spam. Unsubscribe anytime.</small>
          </span>
        </label>
      )}
      <div aria-live="polite">{problem && <Problem>{problem}</Problem>}</div>
      <div className="b-act b-end">
        {connecting ? (
          <>
            <Btn onClick={() => void account.cancel()}>Cancel</Btn>
            <Btn data-first onClick={() => void account.openAgain()}>
              Open the page again
            </Btn>
          </>
        ) : (
          <>
            {/* Our own outage must not keep people from their work. */}
            {skip && (
              <Btn onClick={() => onDone(offline && need === '2fa')}>
                {offline && need === '2fa' ? 'Go on without it' : skip}
              </Btn>
            )}
            <Btn look="primary" data-first onClick={() => void go()}>
              Continue in the browser
            </Btn>
          </>
        )}
      </div>
    </div>
  );
}
