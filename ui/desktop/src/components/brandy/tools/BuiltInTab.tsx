import { Fragment, useState } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { Btn, Toggle } from '../ui';
import { AskDesktop } from './AskDesktop';
import { CHROME, useChrome } from './chrome';
import { ChromeSheet } from './ChromeSheet';
import { DESKTOP, PARTS, SEARCH } from './parts';
import { WEB_SEARCH_ALLOWED } from './webSearch';

function OwnChrome({ on, onOpen }: { on: boolean; onOpen: () => void }) {
  const chrome = useChrome();
  return (
    <li>
      <div>
        <b>Your Chrome</b>
        <p>Lets agents work on the sites where you are signed in there already.</p>
      </div>
      {on && <small>{chrome?.browsers.length ? 'Connected' : 'Waiting for Chrome'}</small>}
      <Btn onClick={onOpen}>{on ? 'Manage' : 'Connect'}</Btn>
    </li>
  );
}

export function BuiltInTab() {
  const { extensionsList, setExtensionEnabled, upsert } = useConfig();
  const [busy, setBusy] = useState('');
  const [asking, setAsking] = useState(false);
  const [chromeOpen, setChromeOpen] = useState(false);
  const chrome = useChrome();

  const set = async (key: string, name: string, on: boolean) => {
    setBusy(key);
    try {
      await setExtensionEnabled(key, on);
      // The words beside this switch say where a search goes, so it is the answer to that question too.
      if (key === SEARCH) await upsert(WEB_SEARCH_ALLOWED, on, false);
    } catch (e) {
      toastError({ title: `Could not change ${name}`, msg: errorMessage(e, 'Try again.') });
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <p className="b-dim b-intro">
        These run on this computer. Turn off what you don’t use: every tool is something the model
        has to read first, so a model on this PC gets faster.
      </p>
      <ul className="b-setrows">
        {PARTS.map(({ key, name, words }) => {
          const entry = extensionsList.find(
            (extension) => (extension.configKey ?? nameToKey(extension.name)) === key
          );
          if (!entry) return null;
          return (
            <Fragment key={key}>
              <li>
                <div>
                  <b>{name}</b>
                  <p>{words}</p>
                </div>
                <Toggle
                  label={name}
                  on={entry.enabled}
                  disabled={busy === key}
                  onChange={(on) =>
                    key === DESKTOP && on ? setAsking(true) : void set(key, name, on)
                  }
                />
              </li>
              {key === CHROME && (
                <OwnChrome on={!!chrome?.on && entry.enabled} onOpen={() => setChromeOpen(true)} />
              )}
            </Fragment>
          );
        })}
      </ul>
      {chromeOpen && <ChromeSheet onClose={() => setChromeOpen(false)} />}
      {asking && (
        <AskDesktop
          where="in new chats"
          onClose={() => setAsking(false)}
          onYes={() => {
            setAsking(false);
            void set(DESKTOP, 'Desktop control', true);
          }}
        />
      )}
    </>
  );
}
