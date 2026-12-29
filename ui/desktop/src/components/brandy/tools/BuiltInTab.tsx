import { useState } from 'react';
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
          if (key === CHROME) {
            const on = !!chrome?.on && !!entry?.enabled;
            return (
              <li key={key}>
                <div>
                  <b>{name}</b>
                  <p>{words}</p>
                </div>
                {on && (
                  <small>{chrome.browsers.length > 0 ? 'Connected' : 'Waiting for Chrome'}</small>
                )}
                <Btn onClick={() => setChromeOpen(true)}>{on ? 'Manage' : 'Connect'}</Btn>
              </li>
            );
          }
          if (!entry) return null;
          return (
            <li key={key}>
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
