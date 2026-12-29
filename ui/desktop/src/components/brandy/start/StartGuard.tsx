import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { acpReadDefaults } from '../../../acp/providers';
import { TitleBar } from '../../Layout/TitleBar';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { Btn } from '../ui';
import { FirstStart, StartFrame } from './FirstStart';

const TRIES = 4;
const WAIT_MS = 1000;

type State = 'checking' | 'silent' | 'first-start' | 'in';

function NoEngine({ onRetry }: { onRetry: () => void }) {
  return (
    <StartFrame>
      <h1 className="b-h1">The agents did not wake up</h1>
      <p className="b-lead">
        The part of the app that runs them gave no answer. Your work is safe. If trying again does
        not help, restart the app.
      </p>
      <div className="b-act">
        <Btn onClick={() => void window.electron.brandy.openOwnFolder('logs')}>Open the logs</Btn>
        <span className="b-grow" />
        <Btn onClick={() => window.electron.restartApp()}>Restart the app</Btn>
        <Btn look="primary" onClick={onRetry}>
          Try again
        </Btn>
      </div>
    </StartFrame>
  );
}

/** Lets the user in once the app has an AI model, or once they want to look around without. */
export function StartGuard({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { currentProvider, getFallbackModelAndProvider, refreshCurrentModelAndProvider } =
    useModelAndProvider();
  const [state, setState] = useState<State>('checking');

  const check = useCallback(async () => {
    setState('checking');
    for (let left = TRIES; left > 0; left--) {
      try {
        const { providerId } = await acpReadDefaults();
        const fallback = providerId ? null : await getFallbackModelAndProvider();
        if (fallback?.provider && fallback.model) await refreshCurrentModelAndProvider();
        setState(providerId || fallback?.provider ? 'in' : 'first-start');
        return;
      } catch (error) {
        console.error('[Brandy] The engine did not say which model it uses:', error);
        if (left > 1) await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      }
    }
    setState('silent');
  }, [getFallbackModelAndProvider, refreshCurrentModelAndProvider]);

  useEffect(() => {
    void check();
  }, [check]);

  useEffect(() => {
    if (state !== 'first-start' || !currentProvider) return;
    navigate('/', { replace: true });
    setState('in');
  }, [state, currentProvider, navigate]);

  if (state === 'in') return children;
  if (state === 'silent') return <NoEngine onRetry={() => void check()} />;
  if (state === 'first-start') return <FirstStart onLookAround={() => setState('in')} />;
  return (
    <div className="b-app">
      <TitleBar />
    </div>
  );
}
