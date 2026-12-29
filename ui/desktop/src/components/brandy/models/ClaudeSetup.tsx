import { useEffect, useRef, useState } from 'react';
import { acpEnableProvider } from '../../../acp/providers';
import { toastSuccess } from '../../../toasts';
import type { ProviderDetails } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { modelLogo, ToolLogo } from '../ToolLogo';
import { Btn, Problem } from '../ui';
import { CLAUDE_CODE, CLAUDE_PROBLEMS, claudePlan, useClaude } from './claude';
import { disconnect, refreshServices, tryService } from './services';

/** Claude Code does its own sign-in. This gets it ready and opens that. */
export function ClaudeSetup({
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
  const now = useClaude();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    void window.electron.brandy.claude.look();
    return () => {
      gone.current = true;
    };
  }, []);

  const connect = async () => {
    setError('');
    const { step } = await window.electron.brandy.claude.connect();
    if (step !== 'in' || gone.current) return;
    setChecking(true);
    try {
      await acpEnableProvider(CLAUDE_CODE);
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
    toastSuccess({
      title: 'Claude is disconnected',
      msg: 'Claude Code itself stays signed in on this computer.',
    });
  };

  if (!now) return <i className="b-run-dots" role="status" aria-label="Looking for Claude Code" />;

  const connected = now.step === 'in' && service.is_configured;
  const busy = checking || now.doing !== null;
  const waiting =
    now.doing === 'installing'
      ? 'Getting Claude Code from Anthropic. This can take a few minutes.'
      : now.doing === 'signing-in'
        ? 'Finish the sign-in in your browser.'
        : busy
          ? 'Checking Claude Code…'
          : '';

  return (
    <div className="b-form">
      {heading && (
        <div className="b-connect-h b-flush">
          <ToolLogo name="Claude" picture={modelLogo(CLAUDE_CODE)} />
          <div>
            <h2 className="b-h2">Claude plan</h2>
            <p className="b-dim">
              {connected && now.email
                ? `Connected as ${now.email}`
                : connected
                  ? 'Connected through Claude Code'
                  : 'Use the Claude plan you have'}
            </p>
          </div>
        </div>
      )}
      {!connected && !busy && (
        <p>
          {now.step === 'absent'
            ? 'Your Claude plan works through Claude Code, a free program from Anthropic. It isn’t on this computer yet, so it is downloaded and installed first (about 250 MB). Then your browser opens to sign in.'
            : now.step === 'in'
              ? `Claude Code is on this computer and signed in${now.email ? ` as ${now.email}` : ''}.`
              : 'Your Claude plan works through Claude Code, which is on this computer. Your browser opens so you can sign in at Anthropic.'}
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
      {now.problem && !busy && <Problem>{CLAUDE_PROBLEMS[now.problem]}</Problem>}
      {error && !busy && (
        <div role="alert">
          <Problem>Claude Code didn’t answer. Try again in a minute.</Problem>
          <details className="b-fold">
            <summary>What Claude Code said</summary>
            <p className="b-path">{error}</p>
          </details>
        </div>
      )}
      <p className="b-note">
        Uses the limits of your {connected ? `${claudePlan(now)} plan` : 'Claude plan'}. The sign-in
        stays in Claude Code. Brandy Agents never sees it.
      </p>
      <div className="b-act">
        {now.doing ? (
          <Btn onClick={() => void window.electron.brandy.claude.cancel()}>Cancel</Btn>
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
            {now.step === 'absent' ? 'Install and connect' : 'Connect'}
          </Btn>
        )}
      </div>
    </div>
  );
}
