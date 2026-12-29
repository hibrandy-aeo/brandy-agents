import { useEffect, useState } from 'react';
import { toastError } from '../../../toasts';
import { AccountForm, PROBLEMS } from '../account/AccountForm';
import { useAccount, WELCOME } from '../account/account';
import { Btn, Confirm, Problem, Toggle } from '../ui';
import { Soon } from './CloudSection';
import { Row, Rows } from './rows';

const { account } = window.electron.brandy;
const TWO_STEP = {
  none: 'Not set up. A passkey or an authenticator app keeps others out of your account.',
  passkey: 'You use a passkey.',
  totp: 'You use an authenticator app.',
};

export function AccountSection() {
  const state = useAccount();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => void account.refresh(), []);

  if (!state) return null;
  if (state.step !== 'in' && !state.open) {
    return (
      <section className="b-nowmodel">
        <div>
          <b>The free Brandy account is on its way</b>
          <p className="b-dim">
            One sign-in for this app and hibrandy.com. Everything works without it.
          </p>
        </div>
        <Soon />
      </section>
    );
  }
  if (state.step !== 'in') {
    return (
      <section className="b-accountbox">
        {state.problem && state.step === 'out' && <Problem>{PROBLEMS[state.problem]}</Problem>}
        <AccountForm {...WELCOME} skip={undefined} onDone={() => {}} />
      </section>
    );
  }

  const saveTips = (updates: boolean) =>
    void account.setUpdates(updates).catch(() =>
      toastError({
        title: 'Your choice was not saved',
        msg: 'hibrandy.com can’t be reached right now. Try again in a moment.',
      })
    );

  return (
    <>
      <Rows>
        <Row title={state.name || state.email} help={state.name ? state.email : undefined}>
          <Btn icon="globe" onClick={() => void window.electron.openExternal(state.accountPage)}>
            Manage account
          </Btn>
        </Row>
        <Row title="Two-step sign-in" help={TWO_STEP[state.twoFactor]}>
          {state.twoFactor === 'none' && (
            <Btn onClick={() => void account.connect('2fa')}>Set up</Btn>
          )}
        </Row>
        <Row title="Send me tips and updates" help="No spam. Unsubscribe anytime.">
          <Toggle label="Send me tips and updates" on={state.updates} onChange={saveTips} />
        </Row>
      </Rows>
      <Rows title="This computer">
        <Row title="Sign out" help="Your chats, files, tools and saved logins stay here.">
          <Btn onClick={() => setLeaving(true)}>Sign out</Btn>
        </Row>
      </Rows>
      {leaving && (
        <Confirm
          title="Sign out of your Brandy account?"
          text="Everything on this computer stays as it is. You can sign in again at any time."
          action="Sign out"
          onConfirm={() => {
            setLeaving(false);
            void account.signOut();
          }}
          onClose={() => setLeaving(false)}
        />
      )}
    </>
  );
}
