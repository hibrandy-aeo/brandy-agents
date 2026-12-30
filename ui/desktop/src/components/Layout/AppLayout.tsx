import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import type { LiveVoiceController } from '../../liveVoice/useLiveVoice';
import { cn } from '../../utils';
import { BuddyHost } from '../brandy/assistant/BuddyHost';
import { BuddyPage } from '../brandy/assistant/BuddyPage';
import { BUDDY_PATH } from '../brandy/assistant/buddy';
import { AskHost } from '../brandy/AskHost';
import { ReadyHost } from '../brandy/ReadyHost';
import { useHere } from '../brandy/space/here';
import type { OpenChat } from '../brandy/space/openChats';
import { Workspace } from '../brandy/space/Workspace';
import { toTerminal } from '../brandy/terminal/terminals';
import { closeSheets } from '../brandy/ui';
import { CommandPalette } from './CommandPalette';
import { NavigationProvider, useNavigationContext } from './NavigationContext';
import { Navigation } from './NavigationPanel';
import { TitleBar } from './TitleBar';

interface AppLayoutProps {
  activeSessions: OpenChat[];
  mainDraft: RefObject<string>;
  threadDraft: RefObject<string>;
  liveVoice: LiveVoiceController;
  /** The settings window while it is open. */
  settings: ReactNode;
}

function useFind() {
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setFinding((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return { finding, setFinding };
}

function useTerminalKey() {
  const navigate = useNavigate();
  const { placeId } = useHere();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '`' || !event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate('/');
      void toTerminal(placeId);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, placeId]);
}

function AppLayoutContent({ settings, ...props }: AppLayoutProps) {
  const { pathname, search } = useLocation();
  // Before the effects of the new page run, so that a sheet it opens right away stays.
  useLayoutEffect(closeSheets, [pathname, search]);
  const atWork = pathname === '/' || pathname === '/pair';
  const atBuddy = pathname === BUDDY_PATH;
  const metBuddy = useRef(false);
  metBuddy.current ||= atBuddy;
  const { isNavExpanded, setIsNavExpanded, navWidth, setNavWidth } = useNavigationContext();
  const { finding, setFinding } = useFind();
  useTerminalKey();
  const drag = useRef<{ x: number; width: number } | null>(null);

  const onGripMove = useCallback(
    (event: React.PointerEvent) => {
      if (drag.current) setNavWidth(drag.current.width + event.clientX - drag.current.x);
    },
    [setNavWidth]
  );

  return (
    <div className="b-app" style={{ '--b-nav': `${navWidth}px` } as React.CSSProperties}>
      <TitleBar navOpen={isNavExpanded} onToggleNav={() => setIsNavExpanded(!isNavExpanded)} />
      <div className={cn('b-body', !isNavExpanded && 'b-closed')}>
        <Navigation onFind={() => setFinding(true)} />
        <div
          className="b-side-grip"
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, width: navWidth };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={onGripMove}
          onPointerUp={() => (drag.current = null)}
        />
        <main className="b-pane">
          <div className={cn('b-pane-in b-fresh', (atWork || atBuddy) && 'hidden')}>
            <Outlet />
          </div>
          {/* The chats stay mounted when the user looks at another page, so they keep working. */}
          <div className={atWork ? 'b-pane-in' : 'hidden'}>
            <Workspace shown={atWork} {...props} />
          </div>
          {metBuddy.current && (
            <div className={atBuddy ? 'b-pane-in' : 'hidden'}>
              <BuddyPage shown={atBuddy} liveVoice={props.liveVoice} />
            </div>
          )}
          <BuddyHost />
          <AskHost />
          <ReadyHost />
        </main>
      </div>
      {settings}
      {finding && <CommandPalette onClose={() => setFinding(false)} />}
    </div>
  );
}

export const AppLayout = (props: AppLayoutProps) => (
  <NavigationProvider>
    <AppLayoutContent {...props} />
  </NavigationProvider>
);
