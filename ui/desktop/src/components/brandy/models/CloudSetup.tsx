import { useEffect, useRef } from 'react';
import { toastSuccess } from '../../../toasts';
import type { ProviderDetails } from '../../../types/providers';
import { modelLogo, ToolLogo } from '../ToolLogo';
import { Btn, Problem } from '../ui';
import {
  CLOUD,
  CLOUD_NOT_TOLD,
  CLOUD_PROBLEMS,
  isNearlyUsed,
  nextDate,
  openPage,
  usedLine,
  useCloud,
} from './cloud';
import { disconnect, refreshServices } from './services';

/** Whoever buys a plan in the browser finds it here when they come back. */
function useFreshPlan() {
  useEffect(() => {
    const refresh = () => void window.electron.brandy.cloud.refresh();
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
}

/** The sign-in happens on the website. This shows the code that belongs to it and waits. */
export function CloudSetup({
  heading = true,
  onDone,
  onBack,
  backLabel = 'Back',
}: {
  heading?: boolean;
  onDone: (service: ProviderDetails) => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  const now = useCloud();
  useFreshPlan();
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const done = async () => {
    const service = (await refreshServices()).find(({ name }) => name === CLOUD);
    if (service && !gone.current) onDone(service);
  };

  const connect = async () => {
    const { step, plan } = await window.electron.brandy.cloud.connect();
    if (step === 'in' && plan) await done();
  };

  const leave = async () => {
    const told = await disconnect({ name: CLOUD } as ProviderDetails);
    toastSuccess({
      title: 'Brandy Cloud is disconnected',
      msg: told ? 'The sign-in was deleted from this computer.' : CLOUD_NOT_TOLD,
    });
  };

  if (!now) return <i className="b-run-dots" role="status" aria-label="Looking at Brandy Cloud" />;

  const { step, plan } = now;
  return (
    <div className="b-form">
      {heading && (
        <div className="b-connect-h b-flush">
          <ToolLogo name="Brandy Cloud" picture={modelLogo(CLOUD)} />
          <div>
            <h2 className="b-h2">Brandy Cloud</h2>
            <p className="b-dim">
              {step === 'in'
                ? `Connected as ${now.email}`
                : 'Strong models for jobs your computer finds hard'}
            </p>
          </div>
        </div>
      )}
      {step === 'out' && (
        <p>
          Your browser opens Brandy Cloud. Sign in there with your email, compare the code and come
          back.
        </p>
      )}
      {step === 'connecting' && now.code && (
        <div className="b-code-box" role="status">
          <p>Confirm in your browser that it shows this code:</p>
          <strong>{now.code}</strong>
          <button type="button" className="b-link" onClick={() => openPage(now.codePage)}>
            Open the page again
          </button>
        </div>
      )}
      {step === 'in' && plan && (
        <div className="b-planuse">
          <p>
            <b>{usedLine(plan)}</b>
            <span className="b-dim">{nextDate(plan)}</span>
          </p>
          <div className="b-meter b-tall" aria-hidden="true">
            <i className="b-go" style={{ width: `${Math.min(plan.used, 100)}%` }} />
          </div>
          {isNearlyUsed(plan) && (
            <p className="b-dim">
              When it is used up, choose a model on this computer. You’re never charged extra.
            </p>
          )}
        </div>
      )}
      {step === 'in' && !plan && (
        <p>
          This account has no plan yet. Everything in the app also works without one, with a free
          model on this computer.
        </p>
      )}
      {now.problem && step === 'out' && <Problem>{CLOUD_PROBLEMS[now.problem]}</Problem>}
      <p className="b-note">
        The text and pictures of your jobs are sent to Brandy Cloud to be answered. They aren’t
        kept.{' '}
        {step === 'in' && (
          <button type="button" className="b-link" onClick={() => openPage(now.accountPage)}>
            Open your account
          </button>
        )}
      </p>
      <div className="b-act">
        {step === 'connecting' ? (
          <Btn onClick={() => void window.electron.brandy.cloud.cancel()}>Cancel</Btn>
        ) : (
          onBack && <Btn onClick={onBack}>{backLabel}</Btn>
        )}
        <span className="b-grow" />
        {step === 'in' && <Btn onClick={() => void leave()}>Disconnect</Btn>}
        {step !== 'in' && (
          <Btn
            look="primary"
            data-first
            disabled={step === 'connecting'}
            onClick={() => void connect()}
          >
            {step === 'connecting' ? 'Waiting for you to sign in…' : 'Connect'}
          </Btn>
        )}
        {step === 'in' && plan && (
          <Btn look="primary" data-first onClick={() => void done()}>
            Choose a model
          </Btn>
        )}
        {step === 'in' && !plan && (
          <Btn look="primary" icon="out" data-first onClick={() => openPage(now.plansPage)}>
            See the plans
          </Btn>
        )}
      </div>
    </div>
  );
}
