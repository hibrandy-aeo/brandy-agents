import { useEffect, useRef, useState } from 'react';
import { acpEnableProvider } from '../../../acp/providers';
import { toastSuccess } from '../../../toasts';
import type { ProviderDetails } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { modelLogo, ToolLogo } from '../ToolLogo';
import { Btn, Problem } from '../ui';
import { PLAN_PROGRAMS, planProblem, usePlans } from './plans';
import { disconnect, refreshServices, tryService } from './services';

const LOGOS = { gemini: 'google', grok: 'xai' };

/** A plan that works through a program of its maker, which does its own sign-in. */
export function PlanSetup({
  service,
  heading = true,
  onDone,
  onBack,
  backLabel = 'Back',
}: {
  service: ProviderDetails;
  heading?: boolean;
  onDone: (service: ProviderDetails) => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  const words = PLAN_PROGRAMS[service.name];
  const { kind, name, maker, program, size, privacy } = words;
  const now = usePlans()?.[kind];
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const connect = async () => {
    setError('');
    const { step, problem } = await window.electron.brandy.plans.connect(kind);
    if (step !== 'in' || problem || gone.current) return;
    setChecking(true);
    try {
      await acpEnableProvider(service.name);
      const ready = await tryService(service);
      await refreshServices();
      if (!gone.current) onDone(ready);
    } catch (e) {
      if (!gone.current) setError(errorMessage(e, 'No answer.'));
    } finally {
      if (!gone.current) setChecking(false);
    }
  };

  const leave = async () => {
    await disconnect(service);
    toastSuccess({ title: `${name} is disconnected`, msg: 'You are signed out on this computer.' });
  };

  if (!now) return <i className="b-run-dots" role="status" aria-label={`Looking for ${program}`} />;

  const connected = now.step === 'in' && service.is_configured;
  const busy = checking || now.doing !== null;
  const waiting =
    now.doing === 'getting'
      ? `Getting ${program} from ${maker}${now.done ? `, ${now.done}% done` : ''}.`
      : now.doing === 'signing-in'
        ? 'Finish the sign-in in your browser.'
        : busy
          ? `Checking ${program}…`
          : '';

  return (
    <div className="b-form">
      {heading && (
        <div className="b-connect-h b-flush">
          <ToolLogo name={name} picture={modelLogo(LOGOS[kind])} />
          <div>
            <h2 className="b-h2">{name} plan</h2>
            <p className="b-dim">
              {connected ? `Connected through ${program}` : `Use the ${name} plan you have`}
            </p>
          </div>
        </div>
      )}
      {!connected && !busy && (
        <p>
          Your {name} plan works through {program}, a free program from {maker}.{' '}
          {now.step === 'absent'
            ? `It is downloaded first (${size}). Then your browser opens so you can sign in at ${maker}.`
            : `Your browser opens so you can sign in at ${maker}.`}{' '}
          This is new in Brandy Agents and hasn’t been tried with every kind of account yet.
        </p>
      )}
      {waiting && (
        <p role="status" className="b-waiting">
          <i className="b-run-dots" aria-hidden />
          {waiting}
        </p>
      )}
      {now.doing === 'signing-in' && now.page && (
        <p className="b-note">
          No page opened?{' '}
          <button
            type="button"
            className="b-link"
            onClick={() => void window.electron.openExternal(now.page)}
          >
            Open the sign-in page
          </button>
        </p>
      )}
      {now.problem && !busy && <Problem>{planProblem(now.problem, words)}</Problem>}
      {error && !busy && (
        <div role="alert">
          <Problem>
            You’re signed in, but {program} didn’t start a chat. Your plan may not include it.
          </Problem>
          <details className="b-fold">
            <summary>What {program} said</summary>
            <p className="b-path">{error}</p>
          </details>
        </div>
      )}
      <p className="b-note">
        Uses the limits of your {name} plan. The sign-in stays in {program}. Brandy Agents never
        reads it. {privacy}
      </p>
      <div className="b-act">
        {now.doing ? (
          <Btn onClick={() => void window.electron.brandy.plans.cancel(kind)}>Cancel</Btn>
        ) : (
          onBack && <Btn onClick={onBack}>{backLabel}</Btn>
        )}
        <span className="b-grow" />
        {connected ? (
          <>
            <Btn onClick={() => void leave()}>Disconnect</Btn>
            <Btn look="primary" data-first onClick={() => onDone(service)}>
              Choose a model
            </Btn>
          </>
        ) : (
          <Btn look="primary" data-first disabled={busy} onClick={() => void connect()}>
            {now.step === 'absent' ? 'Download and connect' : 'Connect'}
          </Btn>
        )}
      </div>
    </div>
  );
}
