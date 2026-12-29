import { useEffect, useState } from 'react';
import type { IpcRendererEvent } from 'electron';
import { NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router';
import { cn } from '../../utils';
import { IconBtn } from '../brandy/ui';

const isMac = () => (window.electron?.platform ?? 'darwin') === 'darwin';

function useFullScreen(): boolean {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!isMac()) return;
    window.electron
      .getIsFullScreen()
      .then(setFull)
      .catch(() => {});
    return window.electron.on('fullscreen-change', (_event: IpcRendererEvent, ...args: unknown[]) =>
      setFull(Boolean(args[0]))
    );
  }, []);
  return full;
}

/** Where the page stands in the pages seen before. The router keeps the place in the history. */
function useSteps() {
  useLocation();
  const type = useNavigationType();
  const at = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  const [last, setLast] = useState(at);
  const end = type === NavigationType.Push ? at : Math.max(last, at);
  if (end !== last) setLast(end);
  return { canGoBack: at > 0, canGoOn: at < end };
}

function Steps() {
  const navigate = useNavigate();
  const { canGoBack, canGoOn } = useSteps();
  return (
    <>
      <IconBtn icon="back" label="Back" disabled={!canGoBack} onClick={() => navigate(-1)} />
      <IconBtn icon="right" label="Forward" disabled={!canGoOn} onClick={() => navigate(1)} />
    </>
  );
}

/** The app draws its own title bar. The window buttons sit on top of it, on the right or left. */
export function TitleBar({
  navOpen,
  onToggleNav,
}: {
  navOpen?: boolean;
  onToggleNav?: () => void;
}) {
  const full = useFullScreen();
  return (
    <header className={cn('b-bar', isMac() && !full && 'b-mac', onToggleNav && 'b-over-nav')}>
      {onToggleNav && (
        <div className={cn('b-bar-l', !navOpen && 'b-closed')}>
          <IconBtn
            icon="panel"
            label={navOpen ? 'Hide sidebar' : 'Show sidebar'}
            onClick={onToggleNav}
          />
          <Steps />
        </div>
      )}
    </header>
  );
}
