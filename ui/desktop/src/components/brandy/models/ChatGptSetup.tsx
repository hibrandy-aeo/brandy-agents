import { useEffect, useRef, useState } from 'react';
import { toastSuccess } from '../../../toasts';
import type { ProviderDetails } from '../../../types/providers';
import { modelLogo, ToolLogo } from '../ToolLogo';
import { Btn, Problem } from '../ui';
import {
  CHATGPT,
  manageUsage,
  NOT_TOLD,
  PROBLEMS,
  rememberWelcome,
  useChatGpt,
  wasWelcomed,
} from './chatgpt';
import { disconnect, refreshServices } from './services';

/** Signing in happens on OpenAI's own page. This only opens it and waits. */
export function ChatGptSetup({
  heading = true,
  start = false,
  onDone,
  onBack,
  backLabel = 'Back',
}: {
  heading?: boolean;
  /** Opens the sign-in right away, for a button that already said so. */
  start?: boolean;
  onDone: (service: ProviderDetails) => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  const now = useChatGpt();
  const [welcome, setWelcome] = useState(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const done = async () => {
    const service = (await refreshServices()).find((one) => one.name === CHATGPT);
    if (service && !gone.current) onDone(service);
  };

  const connect = async (another = false) => {
    const { step } = await window.electron.brandy.chatgpt.connect(another);
    if (step !== 'in') return;
    if (wasWelcomed()) return done();
    rememberWelcome();
    await refreshServices();
    setWelcome(true);
  };

  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    void connect();
  });

  const leave = async () => {
    const told = await disconnect({ name: CHATGPT } as ProviderDetails);
    toastSuccess({
      title: 'ChatGPT is disconnected',
      msg: told ? 'The sign-in was deleted from this computer.' : NOT_TOLD,
    });
  };

  if (!now) return <i className="b-run-dots" role="status" aria-label="Looking at ChatGPT" />;

  if (welcome) {
    return (
      <div className="b-form">
        <div className="b-connect-h b-flush">
          <ToolLogo name="ChatGPT" picture={modelLogo(CHATGPT)} />
          <div>
            <h2 className="b-h2">You’re using your ChatGPT plan</h2>
            <p className="b-dim">{`Connected as ${now.email}`}</p>
          </div>
        </div>
        <p>
          What the agents do for you, and the schedules you set up, count towards the usage of your
          ChatGPT plan. You can see and limit that in your ChatGPT settings.
        </p>
        <div className="b-act">
          <Btn icon="out" onClick={manageUsage}>
            Manage usage
          </Btn>
          <span className="b-grow" />
          <Btn look="primary" data-first onClick={() => void done()}>
            Got it
          </Btn>
        </div>
      </div>
    );
  }

  const connecting = now.step === 'connecting';
  return (
    <div className="b-form">
      {heading && (
        <div className="b-connect-h b-flush">
          <ToolLogo name="ChatGPT" picture={modelLogo(CHATGPT)} />
          <div>
            <h2 className="b-h2">ChatGPT plan</h2>
            <p className="b-dim">
              {now.step === 'in' ? `Connected as ${now.email}` : 'Use the ChatGPT plan you have'}
            </p>
          </div>
        </div>
      )}
      {now.step === 'out' && (
        <p>
          Your browser opens ChatGPT. Sign in there and come back. ChatGPT can then also search the
          web for your agents.
        </p>
      )}
      {connecting && <p role="status">Finish the sign-in in your browser.</p>}
      {now.problem && now.step === 'out' && <Problem>{PROBLEMS[now.problem]}</Problem>}
      <p className="b-note">
        Uses the limits of your ChatGPT plan.{' '}
        {now.step === 'in' ? (
          <button type="button" className="b-link" onClick={manageUsage}>
            Manage usage
          </button>
        ) : (
          'The sign-in stays on this computer.'
        )}{' '}
        <button
          type="button"
          className="b-link"
          onClick={() => void window.electron.brandy.openPrivacyNote()}
        >
          Privacy note
        </button>
      </p>
      <div className="b-act">
        {connecting ? (
          <Btn onClick={() => void window.electron.brandy.chatgpt.cancel()}>Cancel</Btn>
        ) : (
          onBack && <Btn onClick={onBack}>{backLabel}</Btn>
        )}
        <span className="b-grow" />
        {now.step === 'in' ? (
          <>
            <Btn onClick={() => void leave()}>Disconnect</Btn>
            <Btn onClick={() => void connect(true)}>Use another account</Btn>
            <Btn look="primary" data-first onClick={() => void done()}>
              Choose a model
            </Btn>
          </>
        ) : (
          <Btn look="ink" data-first disabled={connecting} onClick={() => void connect()}>
            {!connecting && <img className="b-onink" src={modelLogo(CHATGPT)} alt="" />}
            {connecting ? 'Waiting for you to sign in…' : 'Continue with ChatGPT'}
          </Btn>
        )}
      </div>
    </div>
  );
}
