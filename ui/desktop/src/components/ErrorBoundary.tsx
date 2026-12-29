import React from 'react';
import { Btn, Logo } from './brandy/ui';
import { writeToUs } from './brandy/mail';
import { WriteToUs } from './brandy/WriteToUs';
import { errorMessage, formatErrorForLogging } from '../utils/conversionUtils';
import { trackErrorWithContext, trackEvent, getErrorType } from '../utils/analytics';

function getCurrentPage(): string {
  return window.location.hash.replace('#', '') || '/';
}

// Capture unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  const reasonStr = formatErrorForLogging(event.reason);
  window.electron.logInfo(`[UNHANDLED REJECTION] ${reasonStr}`);
  trackErrorWithContext(event.reason, {
    component: 'global',
    page: getCurrentPage(),
    action: 'async_operation',
    recoverable: false,
  });
});

// Capture global errors
window.addEventListener('error', (event) => {
  window.electron.logInfo(
    `[GLOBAL ERROR] ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`
  );
  trackErrorWithContext(event.error || event.message, {
    component: event.filename ? event.filename.split('/').pop() : 'unknown',
    page: getCurrentPage(),
    action: 'script_execution',
    recoverable: false,
  });
});

/** The whole page gave up. Everything the user made is on disk, so say that first. */
export function ErrorUI({ error }: { error: string }) {
  const [copied, setCopied] = React.useState(false);
  const version = window?.appConfig?.get('GOOSE_VERSION') as string | undefined;

  const reload = () => {
    trackEvent({ name: 'app_reloaded', properties: { reason: 'error_recovery' } });
    window.electron.reloadApp();
  };
  const copy = async () => {
    await navigator.clipboard.writeText(`Brandy Agents ${version ?? ''}\n${error}`);
    setCopied(true);
  };

  return (
    <main className="b-page b-gave-up">
      <Logo />
      <h1 className="b-h1">Something went wrong</h1>
      <p>Your chats, files and settings are safe. Start again to carry on.</p>
      <div className="b-act">
        <Btn look="primary" onClick={reload}>
          Start again
        </Btn>
        <Btn icon={copied ? 'check' : 'copy'} onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy the details'}
        </Btn>
        <Btn
          icon="mail"
          onClick={() => writeToUs('Something is wrong', `What happened:\n${error}`)}
        >
          Tell us
        </Btn>
      </div>
      <details>
        <summary>What happened</summary>
        <pre>{error}</pre>
      </details>
      <WriteToUs />
    </main>
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Send error to main process
    window.electron.logInfo(`[ERROR] ${error.toString()}\n${errorInfo.componentStack}`);

    const componentMatch = errorInfo.componentStack?.match(/^\s*at\s+(\w+)/);
    const componentName = componentMatch ? componentMatch[1] : undefined;

    trackEvent({
      name: 'app_crashed',
      properties: {
        error_type: getErrorType(error),
        component: componentName,
        page: getCurrentPage(),
      },
    });
  }

  render() {
    if (this.state.hasError) {
      return <ErrorUI error={errorMessage(this.state.error || 'Unknown error')} />;
    }
    return this.props.children;
  }
}
