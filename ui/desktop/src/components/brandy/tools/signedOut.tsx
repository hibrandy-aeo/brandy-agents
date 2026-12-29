import { useEffect, useRef, useState } from 'react';
import { acpRemoveConfig } from '../../../acp/config';
import { toastError, toastSuccess } from '../../../toasts';
import type { FixedExtensionEntry } from '../../ConfigContext';
import { live } from '../live';
import { Btn } from '../ui';
import { askForTools } from './connect';

const { signIns } = window.electron.brandy;

const ended = live<string[]>([], (set) => {
  void signIns.ended().then(set);
  return signIns.onEnded(set);
});

/** The names of the tools that wait for the user to sign in again. */
export const useSignedOut = ended.useValue;

/** Tells the user about sign-ins that ended, and the engine about the ones that came back. */
export function SignInHost() {
  const names = useSignedOut();
  const known = useRef<string[] | null>(null);

  // The engine reads its keys again only after it changed them itself.
  useEffect(
    () => signIns.onPutBack(() => void acpRemoveConfig('BRANDY_READ_AGAIN', true).catch(() => {})),
    []
  );

  useEffect(() => {
    const fresh = names.filter((name) => !known.current?.includes(name));
    known.current = names;
    for (const name of fresh) {
      toastError({
        title: `Sign in to ${name} again`,
        msg: `${name} ended the sign-in. Press Reconnect under Plugins, and your agents can use it again.`,
      });
    }
  }, [names]);

  return null;
}

/** Opens the page of the service in the browser, where the user signs in. */
export function Reconnect({ entry }: { entry: FixedExtensionEntry }) {
  const [busy, setBusy] = useState(false);
  const reconnect = async () => {
    setBusy(true);
    try {
      const { enabled: _enabled, configKey: _configKey, ...config } = entry;
      await askForTools(config);
      toastSuccess({ title: `${entry.name} is connected again` });
    } catch (e) {
      console.warn(`[Brandy] Could not reconnect ${entry.name}:`, e);
      toastError({
        title: `${entry.name} is not connected yet`,
        msg: 'Press Reconnect, sign in on the page that opens, and allow access.',
      });
    }
    setBusy(false);
  };
  return (
    <Btn icon="refresh" disabled={busy} onClick={() => void reconnect()}>
      {busy ? 'Waiting for you…' : 'Reconnect'}
    </Btn>
  );
}
