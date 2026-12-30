import { useState, type ReactNode } from 'react';
import type { AppPart, AppPartsState } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { AssistantCard } from '../assistant';
import type { IconName } from '../marks';
import { ChromeSheet } from '../tools/ChromeSheet';
import { CHROME, useChrome } from '../tools/chrome';
import { Btn, Icon, IconBtn, Sheet } from '../ui';
import { appsOpen, useApps } from './apps';
import { ChromePicture, TerminalPicture } from './pictures';

function Row({
  icon,
  name,
  text,
  children,
}: {
  icon: IconName;
  name: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <li>
      <Icon name={icon} />
      <div>
        <b>{name}</b>
        <small>{text}</small>
      </div>
      {children}
    </li>
  );
}

function PartRow({
  part,
  state,
  icon,
  name,
  text,
}: {
  part: AppPart;
  state: AppPartsState[AppPart] | undefined;
  icon: IconName;
  name: string;
  text: string;
}) {
  const [busy, setBusy] = useState(false);
  const change = async (todo: 'install' | 'remove') => {
    setBusy(true);
    try {
      await window.electron.brandy.apps[todo](part);
    } catch (e) {
      toastError({
        title: `Could not ${todo === 'install' ? 'add' : 'remove'} ${name}`,
        msg: errorMessage(e, 'Try again.'),
      });
    } finally {
      setBusy(false);
    }
  };
  const missing = state?.step !== 'installed';
  return (
    <Row icon={icon} name={name} text={state?.note || text}>
      {state?.can && (
        <Btn disabled={busy} onClick={() => void change(missing ? 'install' : 'remove')}>
          {busy
            ? 'One moment…'
            : { missing: 'Install', old: 'Update', installed: 'Remove' }[state.step]}
        </Btn>
      )}
    </Row>
  );
}

function ChromeCard() {
  const state = useChrome();
  const { extensionsList } = useConfig();
  const [open, setOpen] = useState(false);
  const usable = extensionsList.some(({ name, enabled }) => nameToKey(name) === CHROME && enabled);
  const on = !!state?.on && usable;
  const connected = on && state.browsers.length > 0;
  return (
    <section className="b-appcard">
      <header>
        <Icon name="globe" />
        <h3>Chrome</h3>
        {state && (
          <Btn onClick={() => setOpen(true)}>{connected ? 'Connected' : on ? 'Finish' : 'Add'}</Btn>
        )}
      </header>
      <p>
        Agents read pages, fill in forms and collect what you need, in tabs of their own. They ask
        before a new site.
      </p>
      <ChromePicture />
      {open && <ChromeSheet onClose={() => setOpen(false)} />}
    </section>
  );
}

function WorkCard() {
  const apps = useApps();
  return (
    <section className="b-appcard">
      <header>
        <Icon name="terminal" />
        <h3>Terminal and editor</h3>
      </header>
      <p>Start a job without leaving the window you work in. It uses the same brand and model.</p>
      <ul>
        <Row icon="monitor" name="Desktop app" text="You are using it now" />
        <PartRow
          part="terminal"
          state={apps?.terminal}
          icon="terminal"
          name="Terminal"
          text="Start Brandy by typing its name in any folder"
        />
        <PartRow
          part="vscode"
          state={apps?.vscode}
          icon="code"
          name="VS Code"
          text="Brandy in a panel beside your files"
        />
      </ul>
      <TerminalPicture command={'brandy "Three openings for our spring campaign"'} />
    </section>
  );
}

/** Everywhere Brandy works, next to this window. */
function AppsSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet label="Apps and extensions" onClose={onClose} className="b-apps">
      <div className="b-apps-h">
        <h2>Apps and extensions</h2>
        <IconBtn icon="x" label="Close" onClick={onClose} />
      </div>
      <div className="b-apps-in">
        <h1>Brandy, wherever you work</h1>
        <AssistantCard onOpen={onClose} />
        <div className="b-apps-two">
          <ChromeCard />
          <WorkCard />
        </div>
      </div>
    </Sheet>
  );
}

export function AppsHost() {
  return appsOpen.useValue() ? <AppsSheet onClose={() => appsOpen.set(false)} /> : null;
}
