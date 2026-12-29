import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { needAccount } from '../account/account';
import { ToolLogo } from '../ToolLogo';
import { Btn, Field, Problem, Sheet } from '../ui';
import {
  askForTools,
  prepared,
  whyNot,
  withKey,
  type Connectable,
  type RemoteTool,
} from './connect';

type State =
  | { step: 'form' }
  | { step: 'busy' }
  | { step: 'failed'; error: string }
  | { step: 'done'; tools: RemoteTool[] };

/** Asks only for what is missing, tries the connection for real, and saves it when it works. */
export function ConnectSheet({ item, onClose }: { item: Connectable; onClose: () => void }) {
  const { upsert, remove, addExtension, extensionsList } = useConfig();
  const [target, setTarget] = useState(item);
  const [values, setValues] = useState<Record<string, string>>({});
  const [state, setState] = useState<State>({ step: 'form' });
  const [copied, setCopied] = useState(false);
  const attempt = useRef(0);
  useEffect(
    () => () => {
      attempt.current = -1;
    },
    []
  );

  const complete = target.fields.every((field) => !field.required || values[field.id]?.trim());

  const connect = async () => {
    if (!(await needAccount(`Agents can work in ${item.name} once it is connected.`))) return;
    const mine = ++attempt.current;
    const current = () => attempt.current === mine;
    setState({ step: 'busy' });
    let secrets: Record<string, string> = {};
    try {
      const ready = await prepared(target, values);
      const { config } = ready;
      secrets = ready.secrets;
      for (const [name, value] of Object.entries(secrets)) await upsert(name, value, true);
      const tools = await askForTools(config);
      if (!current()) return;
      await addExtension(config.name, config, true);
      setState({ step: 'done', tools });
    } catch (e) {
      const inUse = extensionsList.flatMap(
        (entry) => ('env_keys' in entry && entry.env_keys) || []
      );
      for (const name of Object.keys(secrets)) {
        if (!inUse.includes(name)) await remove(name, true);
      }
      const error = errorMessage(e, 'No answer.');
      window.electron.logInfo(`Could not connect ${item.name}: ${error}`);
      if (current()) setState({ step: 'failed', error });
    }
  };

  const signsIn = target.access === 'account';
  const surelySignsIn = signsIn && !target.maySignIn;

  if (state.step === 'done') {
    return (
      <Sheet label={`${item.name} is connected`} onClose={onClose}>
        <div className="b-connect-h">
          <ToolLogo name={item.name} picture={item.logo} />
          <div>
            <h2 className="b-h2">{item.name} is connected</h2>
            <p className="b-dim">
              {target.provesKey
                ? `Your agents can do ${state.tools.length} ${state.tools.length === 1 ? 'thing' : 'things'} with it, from the next chat on.`
                : 'Your agents can use it from the next chat on. The key is tried the first time they do.'}
            </p>
          </div>
        </div>
        <div className="b-act b-end">
          <Btn look="primary" data-first onClick={onClose}>
            Done
          </Btn>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet label={`Connect ${item.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void connect();
        }}
      >
        <div className="b-connect-h">
          <ToolLogo name={item.name} picture={item.logo} />
          <div>
            <h2 className="b-h2">Connect {item.name}</h2>
            {item.words && <p className="b-dim">{item.words}</p>}
          </div>
        </div>
        {target.note && <p className="b-sheet-p">{target.note}</p>}
        {target.runs && (
          <div className="b-runs">
            <p>This starts a program on your computer. Only add it if you trust who made it.</p>
            <code>{target.runs}</code>
          </div>
        )}
        {target.fields.length > 0 && (
          <fieldset className="b-form" disabled={state.step === 'busy'}>
            {target.fields.map((field, index) => (
              <Field
                key={field.id}
                label={field.required ? field.label : `${field.label} (optional)`}
                help={
                  <>
                    {field.help}
                    {field.link && (
                      <>
                        {' '}
                        <button
                          type="button"
                          className="b-link"
                          onClick={() => void window.electron.openExternal(field.link!)}
                        >
                          Open that page
                        </button>
                      </>
                    )}
                  </>
                }
              >
                <input
                  className="b-input"
                  type={field.secret ? 'password' : 'text'}
                  autoComplete="off"
                  spellCheck={false}
                  data-first={index === 0 || undefined}
                  value={values[field.id] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues({ ...values, [field.id]: e.target.value })}
                />
              </Field>
            ))}
          </fieldset>
        )}
        <div aria-live="polite">
          {state.step === 'busy' ? (
            <p className="b-sheet-p">
              {target.maySignIn
                ? `Asking ${item.name} what it can do. If a page opens in your browser, sign in there, allow access, and come back.`
                : signsIn
                  ? `Your browser opens ${item.name}. Sign in there and allow access, then come back.`
                  : target.runs
                    ? 'Starting it. The first time can take a minute, because it may have to download.'
                    : `Asking ${item.name} what it can do…`}
            </p>
          ) : state.step === 'failed' ? (
            <>
              <Problem>{whyNot(target, state.error)}</Problem>
              <div className="b-links">
                {signsIn && !target.runs && (
                  <button
                    type="button"
                    onClick={() => {
                      setTarget(withKey(target));
                      setState({ step: 'form' });
                    }}
                  >
                    Use a key instead
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(state.error).then(() => setCopied(true));
                  }}
                >
                  {copied ? 'Copied' : 'Copy error details'}
                </button>
              </div>
            </>
          ) : (
            <p className="b-note">
              {target.maySignIn
                ? `If ${item.name} asks you to sign in, that happens on its own page in your browser, and the app never sees your password. What agents ask goes to ${target.by}, under its own terms.`
                : signsIn
                  ? `You sign in with your own ${item.name} account in your browser. The app never sees your password. The page may call this app “goose”, after the engine inside it.`
                  : target.fields.some((field) => field.secret)
                    ? 'Keys stay on this computer and go only to the service itself.'
                    : `What agents ask goes to ${target.by}, under its own terms.`}
            </p>
          )}
        </div>
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            look="primary"
            type="submit"
            data-first={target.fields.length === 0 || undefined}
            disabled={!complete || state.step === 'busy'}
          >
            {state.step === 'busy'
              ? surelySignsIn
                ? 'Waiting for you…'
                : 'Connecting…'
              : state.step === 'failed'
                ? 'Try again'
                : surelySignsIn
                  ? 'Sign in'
                  : 'Connect'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
