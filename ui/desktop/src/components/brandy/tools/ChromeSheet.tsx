import { useState, type ReactNode } from 'react';
import type { ChromeState } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { Btn, Confirm, Icon, Sheet, Toggle } from '../ui';
import { changeChrome, CHROME, CHROME_TOOLS, useChrome } from './chrome';

const EXTENSIONS_PAGE = 'chrome://extensions';

const api = () => window.electron.brandy.chrome;

function CopyBtn({ text, children }: { text: string; children: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Btn
      icon={copied ? 'check' : 'copy'}
      onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      {copied ? 'Copied' : children}
    </Btn>
  );
}

const Heading = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <h2 className="b-h2">{title}</h2>
    <p className="b-sheet-p">{children}</p>
  </>
);

function Offer({
  busy,
  onConnect,
  onClose,
}: {
  busy: boolean;
  onConnect: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label="Connect Chrome" onClose={onClose}>
      <Heading title="Let agents work in your Chrome">
        They get tabs of their own, in an orange group named Brandy, while you keep using yours.
        They can work on sites where you are signed in, such as your social accounts.
      </Heading>
      <ul className="b-cr-facts">
        <li>
          <Icon name="shield" />
          They ask before a new site, and before they send, publish, buy or delete anything.
        </li>
        <li>
          <Icon name="key" />
          They never sign in for you or fill in passwords, cards or codes.
        </li>
        <li>
          <Icon name="monitor" />
          They can’t see your other tabs. You can hand one over with the Brandy button in Chrome.
        </li>
        <li>
          <Icon name="globe" />
          What is on their pages goes to the model you chose, unless it runs on this computer.
        </li>
      </ul>
      <div className="b-act b-end">
        <Btn onClick={onClose}>Not now</Btn>
        <Btn data-first look="ink" disabled={busy} onClick={onConnect}>
          {busy ? 'Connecting…' : 'Connect Chrome'}
        </Btn>
      </div>
    </Sheet>
  );
}

function ByHand({ folder }: { folder: string }) {
  return (
    <ol className="b-cr-steps">
      <li>
        <div>
          Paste this into the address bar of Chrome:{' '}
          <code className="b-code">{EXTENSIONS_PAGE}</code>
        </div>
        <CopyBtn text={EXTENSIONS_PAGE}>Copy</CopyBtn>
      </li>
      <li>
        <div>
          Turn on <b>Developer mode</b> at the top right, and leave it on.
        </div>
      </li>
      <li>
        <div>
          Drag the folder <b>{folder.split(/[\\/]/).pop()}</b> onto that page.
        </div>
        <Btn icon="folder" onClick={() => void api().getExtension()}>
          Show folder
        </Btn>
      </li>
    </ol>
  );
}

function Waiting({
  state,
  onStop,
  onClose,
}: {
  state: ChromeState;
  onStop: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label="Add Brandy to Chrome" onClose={onClose}>
      <Heading title="Add Brandy to Chrome">
        {state.inStore
          ? 'Press “Add to Chrome” on the page that opens.'
          : 'You do this once. After that it connects by itself whenever Chrome is open.'}
      </Heading>
      {state.inStore ? (
        <Btn look="ink" icon="out" data-first onClick={() => void api().getExtension()}>
          Open the Chrome Web Store
        </Btn>
      ) : (
        <ByHand folder={state.folder} />
      )}
      <p className="b-cr-wait" role="status">
        <i className="b-run-dots" aria-hidden="true" />
        Waiting for Chrome. If you added it before, just open Chrome.
      </p>
      <div className="b-act b-end">
        <Btn onClick={onStop}>Disconnect</Btn>
        <Btn onClick={onClose}>Close</Btn>
      </div>
    </Sheet>
  );
}

function Connected({
  state,
  onStop,
  onClose,
}: {
  state: ChromeState;
  onStop: () => void;
  onClose: () => void;
}) {
  const change = (what: () => Promise<void>) =>
    void changeChrome(what).catch((e) =>
      toastError({ title: 'Could not change this', msg: errorMessage(e, 'Try again.') })
    );
  const paused = state.browsers.every((browser) => browser.paused);
  const names = [...new Set(state.browsers.map((browser) => browser.name))].join(' and ');
  return (
    <Sheet label="Chrome" onClose={onClose}>
      <Heading title={paused ? 'Paused in Chrome' : 'Chrome is connected'}>
        {paused
          ? 'To let agents work there again, press the Brandy button under the puzzle icon, then “Go on”.'
          : `Agents can work in ${names} from the next chat on. It shows a bar at the top while they do. To stop them, or to hand over one of your tabs, press the Brandy button under the puzzle icon there.`}
      </Heading>
      <ul className="b-setrows">
        <li>
          <div>
            <b>Ask before a new site</b>
            <p>Sending, publishing, buying and deleting follow your guardrails either way.</p>
          </div>
          <Toggle
            label="Ask before a new site"
            on={state.askFirst}
            onChange={(on) => change(() => api().askFirst(on))}
          />
        </li>
      </ul>
      {state.askFirst && state.sites.length > 0 && (
        <>
          <h3 className="b-h3">Sites you allowed</h3>
          <ul className="b-words b-cr-sites">
            {state.sites.map((site) => (
              <li key={site}>
                {site}
                <button
                  type="button"
                  aria-label={`Ask again for ${site}`}
                  title="Ask again"
                  onClick={() => change(() => api().forgetSite(site))}
                >
                  <Icon name="x" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="b-act b-end">
        <Btn onClick={onStop}>Disconnect</Btn>
        <Btn look="ink" data-first onClick={onClose}>
          Done
        </Btn>
      </div>
    </Sheet>
  );
}

/** Lets agents work in the user's Chrome. It shows by itself when the extension answers. */
export function ChromeSheet({ onClose }: { onClose: () => void }) {
  const state = useChrome();
  const { extensionsList, addExtension, removeExtension } = useConfig();
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const tools = extensionsList.find((entry) => nameToKey(entry.name) === CHROME);

  const connect = async () => {
    setBusy(true);
    try {
      await changeChrome(() => api().connect());
      await addExtension(CHROME_TOOLS.name, CHROME_TOOLS, true);
    } catch (e) {
      toastError({ title: 'Could not connect Chrome', msg: errorMessage(e, 'Try again.') });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    try {
      if (tools) await removeExtension(tools.name);
      await changeChrome(() => api().disconnect());
      onClose();
    } catch (e) {
      toastError({ title: 'Could not disconnect Chrome', msg: errorMessage(e, 'Try again.') });
    }
  };

  if (!state) return null;
  if (stopping) {
    return (
      <Confirm
        title="Disconnect Chrome?"
        text="Agents can no longer work in it, and the list of sites you allowed is deleted. You can remove the Brandy button on Chrome’s Extensions page."
        action="Disconnect"
        dismiss="Keep it"
        onConfirm={() => void disconnect()}
        onClose={() => setStopping(false)}
      />
    );
  }
  if (!state.on || !tools?.enabled) {
    return <Offer busy={busy} onConnect={() => void connect()} onClose={onClose} />;
  }
  const Step = state.browsers.length > 0 ? Connected : Waiting;
  return <Step state={state} onStop={() => setStopping(true)} onClose={onClose} />;
}
