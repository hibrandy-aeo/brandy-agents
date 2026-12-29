import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { LockState, SavedLogin } from '../../../brandy/api';
import { toastError, toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { connectionLogo, ToolLogo } from '../ToolLogo';
import { AgentSites } from '../tools/AgentSites';
import { ConnectionSheet } from '../tools/ConnectionSheet';
import { isConnection } from '../tools/connect';
import { Reconnect, useSignedOut } from '../tools/signedOut';
import { openInBrowser } from '../browser/browser';
import { hostOf, LoginSheet } from '../logins/LoginSheet';
import { MoreMenu } from '../menu';
import { Btn, Confirm, Toggle } from '../ui';
import { Row, Rows } from './rows';
import { useKept } from '../kept';

const { lock, logins } = window.electron.brandy;

const AFTER = [
  { minutes: 0, label: 'When Windows locks' },
  { minutes: 5, label: 'After 5 minutes away' },
  { minutes: 15, label: 'After 15 minutes away' },
  { minutes: 60, label: 'After an hour away' },
];

function Lock() {
  const [state, setState] = useKept<LockState | null>('app lock', null);
  const [there, setThere] = useKept<boolean | null>('windows hello', null);
  const look = useCallback(() => void lock.isThere().then(setThere), [setThere]);

  useEffect(() => {
    look();
    setState(lock.atStart);
    // The user may come back from the settings of Windows.
    window.addEventListener('focus', look);
    const off = lock.onChange(setState);
    return () => {
      window.removeEventListener('focus', look);
      off();
    };
  }, [look, setState]);

  if (!state) return null;
  const change = (next: Partial<LockState>) =>
    void lock
      .change({ on: state.on, after: state.after, ...next })
      .then(setState)
      .catch((e) =>
        toastError({ title: 'The app lock did not change', msg: errorMessage(e, 'Try again.') })
      );
  const missing = there === false && !state.on;

  return (
    <Rows title="App lock">
      <Row
        title="Lock this app"
        help={
          missing
            ? 'Set up Windows Hello first. It is the PIN, face or fingerprint of this computer.'
            : 'It opens with Windows Hello: your PIN, face or fingerprint. Agents go on with their work behind it.'
        }
      >
        {missing ? (
          <Btn onClick={() => void lock.openWindowsSettings()}>Set up Windows Hello</Btn>
        ) : (
          <Toggle
            label="Lock this app"
            on={state.on}
            disabled={there === null && !state.on}
            onChange={(on) => change({ on })}
          />
        )}
      </Row>
      {state.on && (
        <Row title="Lock it" help="It is always locked when you open the app.">
          <select
            className="b-input"
            aria-label="Lock it"
            value={state.after}
            onChange={(event) => change({ after: Number(event.target.value) })}
          >
            {AFTER.map(({ minutes, label }) => (
              <option key={minutes} value={minutes}>
                {label}
              </option>
            ))}
          </select>
          <Btn icon="lock" onClick={() => void lock.now()}>
            Lock now
          </Btn>
        </Row>
      )}
    </Rows>
  );
}

function Logins() {
  const navigate = useNavigate();
  const [list, setList] = useKept<SavedLogin[] | null>('logins', null);
  const [canSave, setCanSave] = useKept('logins can be saved', true);
  const [writing, setWriting] = useState<SavedLogin | 'new' | null>(null);
  const [removing, setRemoving] = useState<SavedLogin | null>(null);

  useEffect(() => {
    void logins.canSave().then(setCanSave);
    void logins.list().then(setList);
  }, [setCanSave, setList]);

  const copy = async (login: SavedLogin) => {
    if (await logins.copyPassword(login.id)) {
      toastSuccess({
        title: 'Password copied',
        msg: 'It leaves the clipboard again in 30 seconds.',
      });
    }
  };

  return (
    <section className="b-setgroup">
      <div className="b-head">
        <h2 className="b-h2">Saved logins</h2>
        <span className="b-grow" />
        <Btn icon="plus" disabled={!canSave} onClick={() => setWriting('new')}>
          Add login
        </Btn>
      </div>
      <ul className="b-setrows">
        {list?.map((login) => (
          <li key={login.id}>
            <ToolLogo name={hostOf(login.site)} />
            <div>
              <b>{hostOf(login.site)}</b>
              <p>{login.forAgents ? `${login.name}. Agents may sign in with it.` : login.name}</p>
            </div>
            <Btn icon="copy" onClick={() => void copy(login)}>
              Copy password
            </Btn>
            <MoreMenu
              label={`More for ${hostOf(login.site)}`}
              items={[
                {
                  icon: 'globe',
                  label: 'Open the website',
                  onSelect: () => {
                    navigate('/');
                    void openInBrowser(login.site);
                  },
                },
                { icon: 'edit', label: 'Change', onSelect: () => setWriting(login) },
                login.forAgents
                  ? {
                      icon: 'shield',
                      label: 'Ask before agents use it',
                      onSelect: () => void logins.letAgents(login.id, false).then(setList),
                    }
                  : {
                      icon: 'agents',
                      label: 'Let agents sign in with it',
                      onSelect: () => void logins.letAgents(login.id, true).then(setList),
                    },
                { icon: 'bin', label: 'Remove', onSelect: () => setRemoving(login) },
              ]}
            />
          </li>
        ))}
      </ul>
      <p className="b-note">
        {canSave
          ? 'Encrypted for your Windows account and only on this computer. The app fills them in on their own site in the Browser tab. Agents never see a password.'
          : 'This computer has no safe place for passwords, so the app can’t keep them here.'}
      </p>
      {writing && (
        <LoginSheet
          login={writing === 'new' ? null : writing}
          onSaved={setList}
          onClose={() => setWriting(null)}
        />
      )}
      {removing && (
        <Confirm
          title={`Remove the login for ${hostOf(removing.site)}?`}
          text="The password is deleted from this computer. Your account on the website does not change."
          action="Remove login"
          onConfirm={() => {
            void logins.remove(removing.id).then(setList);
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

function SignedIn() {
  const { extensionsList } = useConfig();
  const signedOut = useSignedOut();
  const [open, setOpen] = useState('');
  const connections = useMemo(() => extensionsList.filter(isConnection), [extensionsList]);
  const entry = connections.find(({ name }) => name === open);
  return (
    <section className="b-setgroup">
      <h2 className="b-h2">Tools you’re signed in to</h2>
      {connections.length === 0 ? (
        <p className="b-note">No tool yet. Connect one under Plugins.</p>
      ) : (
        <ul className="b-setrows">
          {connections.map((connection) => {
            const ended = signedOut.includes(connection.name);
            return (
              <li key={connection.name}>
                <ToolLogo name={connection.name} picture={connectionLogo(connection)} />
                <div>
                  <b>{connection.name}</b>
                  <p>
                    {ended
                      ? 'The sign-in ended. Sign in again to go on.'
                      : 'Stays signed in and renews by itself'}
                  </p>
                </div>
                {ended && <Reconnect entry={connection} />}
                <Btn onClick={() => setOpen(connection.name)}>Manage</Btn>
              </li>
            );
          })}
        </ul>
      )}
      {entry && <ConnectionSheet entry={entry} onClose={() => setOpen('')} />}
    </section>
  );
}

export function SecuritySection() {
  return (
    <>
      <Lock />
      <Logins />
      <section className="b-setgroup">
        <h2 className="b-h2">Agents on websites</h2>
        <AgentSites />
      </section>
      <SignedIn />
    </>
  );
}
