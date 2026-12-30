import { useEffect, useEffectEvent, useState, useRef } from 'react';
import { IpcRendererEvent } from 'electron';
import {
  HashRouter,
  Navigate,
  Routes,
  Route,
  useNavigate,
  useLocation,
  useSearchParams,
} from 'react-router';
import { ErrorUI } from './components/ErrorBoundary';
import { ToastContainer } from 'react-toastify';
import { toastError } from './toasts';
import { StartGuard } from './components/brandy/start/StartGuard';
import { createSession, nameChatAfterMessage } from './sessions';
import { acpListSessions, acpDeleteSession } from './acp/sessions';

import { ChatType } from './types/chat';
import { UserInput } from './types/message';

interface PairRouteState {
  resumeSessionId?: string;
  initialMessage?: UserInput;
}
import { MOVED, useBehind } from './components/brandy/settings/behind';
import { SettingsWindow } from './components/brandy/settings/SettingsWindow';
import { AccountHost } from './components/brandy/account/AccountHost';
import { WriteToUs } from './components/brandy/WriteToUs';
import { ClosingHost } from './components/brandy/ClosingHost';
import { LockHost } from './components/brandy/LockHost';
import { SignInHost } from './components/brandy/tools/signedOut';
import { DownloadHost } from './components/brandy/models/DownloadHost';
import { withChat, type OpenChat } from './components/brandy/space/openChats';
import { ToTab } from './components/brandy/space/ToTab';
import { thisRun } from './components/brandy/threads/leftOver';
import { hasMail } from './components/brandy/threads/mail';
import { keepMemoryFree } from './components/brandy/quiet';
import { isWorking } from './components/brandy/threads/status';
import { AppsHost } from './components/brandy/apps/AppsSheet';
import { ReminderHost } from './components/brandy/reminders/ReminderHost';
import { TeamHost } from './components/brandy/threads/TeamHost';
import { BUDDY_PATH } from './components/brandy/assistant/buddy';
import { buddysChat, readSpace, readThreadNotes } from './components/brandy/workflows/store';
import { OutsideHost } from './components/brandy/outside/OutsideHost';
import { ErasedNote } from './components/brandy/settings/ErasedNote';
import { UpdatedNote } from './components/brandy/updates/UpdatedNote';
import { AppLayout } from './components/Layout/AppLayout';
import { ChatProvider, DEFAULT_CHAT_TITLE } from './contexts/ChatContext';
import LauncherView from './components/LauncherView';

import 'react-toastify/dist/ReactToastify.css';
import { useConfig } from './components/ConfigContext';
import { ModelAndProviderProvider } from './components/ModelAndProviderContext';
import { followAppearance } from './components/brandy/appearance';
import { ThemeProvider } from './contexts/ThemeContext';
import { FeaturesProvider } from './contexts/FeaturesContext';

import AgentsView from './components/brandy/AgentsView';
import WorkflowsView from './components/brandy/workflows/WorkflowsView';
import WorkflowBuilder from './components/brandy/workflows/WorkflowBuilder';
import { runAppOpenAutomations } from './components/brandy/workflows/automations';
import BrandView from './components/brandy/BrandView';
import SkillBuilder from './components/brandy/skills/SkillBuilder';
import { ConnectorPage } from './components/brandy/plugins/ConnectorPage';
import { PluginPage } from './components/brandy/plugins/PluginPage';
import PluginsView from './components/brandy/plugins/PluginsView';
import { ToPlugins } from './components/brandy/plugins/ToPlugins';
import LibraryView from './components/brandy/library/LibraryView';
import { GeneralChats } from './components/brandy/space/GeneralChats';
import ProjectsView from './components/brandy/projects/ProjectsView';
import { UploadPage } from './components/brandy/plugins/UploadPage';
import StandaloneAppView from './components/apps/StandaloneAppView';
import { View } from './utils/navigationUtils';

import { errorMessage } from './utils/conversionUtils';
import { getInitialWorkingDir } from './utils/workingDir';
import { usePageViewTracking } from './hooks/useAnalytics';
import { trackErrorWithContext } from './utils/analytics';
import { AppEvents } from './constants/events';
import { registerPlatformEventHandlers } from './utils/platform_events';
import { reconnectAcpAfterSystemResume } from './acp/acpConnection';
import { useLiveVoice } from './liveVoice/useLiveVoice';

function PageViewTracker() {
  usePageViewTracking();
  return null;
}

// Route Components
export function resolveSessionInitialMessage(
  session: { recipe?: { prompt?: string | null } | null },
  initialMessage?: UserInput
): UserInput | undefined {
  return (
    initialMessage ??
    (session.recipe?.prompt ? { msg: session.recipe.prompt, images: [] } : undefined)
  );
}

export const PairRouteWrapper = ({
  activeSessions,
}: {
  activeSessions: Array<{
    sessionId: string;
    initialMessage?: UserInput;
  }>;
  setActiveSessions: (sessions: Array<{ sessionId: string; initialMessage?: UserInput }>) => void;
}) => {
  const { extensionsList } = useConfig();
  const location = useLocation();
  const routeState =
    (location.state as PairRouteState) || (window.history.state as PairRouteState) || {};
  const [searchParams, setSearchParams] = useSearchParams();
  const isCreatingSessionRef = useRef(false);
  const navigate = useNavigate();

  const resumeSessionId = searchParams.get('resumeSessionId') ?? undefined;
  const initialMessage = routeState.initialMessage;

  useEffect(() => {
    if (initialMessage && !resumeSessionId && !isCreatingSessionRef.current) {
      isCreatingSessionRef.current = true;

      (async () => {
        try {
          const newSession = await createSession(getInitialWorkingDir(), {
            allExtensions: extensionsList,
          });
          await nameChatAfterMessage(newSession, initialMessage.msg);
          const sessionInitialMessage = resolveSessionInitialMessage(newSession, initialMessage);

          window.dispatchEvent(
            new CustomEvent(AppEvents.ADD_ACTIVE_SESSION, {
              detail: {
                sessionId: newSession.id,
                initialMessage: sessionInitialMessage,
              },
            })
          );

          setSearchParams((prev) => {
            prev.set('resumeSessionId', newSession.id);
            return prev;
          });
        } catch (error) {
          console.error('Failed to create session:', error);
          trackErrorWithContext(error, {
            component: 'PairRouteWrapper',
            action: 'create_session',
            recoverable: true,
          });
          toastError({
            title: 'The thread did not start',
            msg: errorMessage(error, 'Try again in a moment.'),
          });
          navigate('/pair', { replace: true, state: { draft: initialMessage.msg } });
        } finally {
          isCreatingSessionRef.current = false;
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMessage, resumeSessionId, setSearchParams, extensionsList]);

  const openResumed = useEffectEvent(() => {
    if (resumeSessionId && !activeSessions.some((s) => s.sessionId === resumeSessionId)) {
      window.dispatchEvent(
        new CustomEvent(AppEvents.ADD_ACTIVE_SESSION, {
          detail: {
            sessionId: resumeSessionId,
            initialMessage: initialMessage,
          },
        })
      );
    }
  });
  // Not when the list changes: a thread that was just deleted is still in the address then, and
  // would come back empty.
  useEffect(() => openResumed(), [resumeSessionId, initialMessage]);

  return null;
};

/** Pages without the app's own title bar. They need another place to drag the window. */
const OWN_WINDOW_ROUTES = ['/launcher', '/standalone-app'];

export function AppInner() {
  const [fatalError, setFatalError] = useState<string | null>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { behind, inSettings } = useBehind(location);
  const shown = inSettings ? behind.location : location;
  const liveVoice = useLiveVoice();
  const { activeSessionId: activeLiveVoiceSessionId, stop: stopLiveVoice } = liveVoice;

  useEffect(() => {
    const hasLiveVoiceEntryPoint = ['/', '/pair', BUDDY_PATH].includes(shown.pathname);
    if (!hasLiveVoiceEntryPoint && activeLiveVoiceSessionId) {
      void stopLiveVoice();
    }
  }, [activeLiveVoiceSessionId, shown.pathname, stopLiveVoice]);

  const [chat, setChat] = useState<ChatType>({
    sessionId: '',
    name: DEFAULT_CHAT_TITLE,
    messages: [],
    recipe: null,
  });

  // What is typed before a chat exists. Open chats stay mounted and keep their own text, these
  // two boxes don't. In refs, because nothing up here has to render on a keystroke.
  const mainDraft = useRef('');
  const threadDraft = useRef('');

  const [activeSessions, setActiveSessions] = useState<OpenChat[]>([]);

  // Automations set to "when the app opens" run here, once per start and at most once a day.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      runAppOpenAutomations().catch((error) =>
        console.error('[Brandy] Could not run the automations that start with the app:', error)
      );
    }, 4000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleAddActiveSession = (event: Event) => {
      const { sessionId, initialMessage } = (
        event as CustomEvent<{
          sessionId: string;
          initialMessage?: UserInput;
        }>
      ).detail;
      // Buddy's chat is open on its own page.
      if (sessionId === buddysChat()) return;

      setActiveSessions((prev) =>
        withChat(prev, { sessionId, initialMessage }, (id) => isWorking(id) || hasMail(id))
      );
    };

    const handleClearInitialMessage = (event: Event) => {
      const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;

      setActiveSessions((prev) => {
        return prev.map((session) => {
          if (session.sessionId === sessionId) {
            return { ...session, initialMessage: undefined };
          }
          return session;
        });
      });
    };

    const handleSessionDeleted = (event: Event) => {
      const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;

      setActiveSessions((prev) => {
        return prev.filter((session) => session.sessionId !== sessionId);
      });
    };

    window.addEventListener(AppEvents.ADD_ACTIVE_SESSION, handleAddActiveSession);
    window.addEventListener(AppEvents.CLEAR_INITIAL_MESSAGE, handleClearInitialMessage);
    window.addEventListener(AppEvents.SESSION_DELETED, handleSessionDeleted);
    return () => {
      window.removeEventListener(AppEvents.ADD_ACTIVE_SESSION, handleAddActiveSession);
      window.removeEventListener(AppEvents.CLEAR_INITIAL_MESSAGE, handleClearInitialMessage);
      window.removeEventListener(AppEvents.SESSION_DELETED, handleSessionDeleted);
    };
  }, []);

  useEffect(keepMemoryFree, []);

  useEffect(() => {
    const handleSystemResume = () => reconnectAcpAfterSystemResume();
    return window.electron.on('system-resume', handleSystemResume);
  }, []);

  useEffect(() => {
    Promise.all([acpListSessions(), readSpace(), readThreadNotes()])
      .then(([{ sessions }, { chats }, notes]) => {
        const mains = Object.values(chats);
        const startedAt = parseInt(thisRun(), 36);
        const phantom = sessions.filter(
          (s) =>
            s.messageCount === 0 &&
            !s.userSetName &&
            !s.hasRecipe &&
            !mains.includes(s.id) &&
            !notes[s.id]?.task &&
            // Another window may have made it just now, for what its user is writing.
            Date.parse(s.createdAt) < startedAt
        );
        for (const s of phantom) {
          acpDeleteSession(s.id).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  const startThread = useEffectEvent(() => void navigate('/pair', { state: { general: true } }));

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isMac = window.electron.platform === 'darwin';
      if ((isMac ? event.metaKey : event.ctrlKey) && !event.shiftKey && event.key === 'n') {
        event.preventDefault();
        startThread();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Prevent default drag and drop behavior globally to avoid opening files in new windows
  // but allow our React components to handle drops in designated areas
  useEffect(() => {
    const preventDefaults = (e: globalThis.DragEvent) => {
      // Only prevent default if we're not over a designated drop zone
      const target = e.target as HTMLElement;
      const isOverDropZone = target.closest('[data-drop-zone="true"]') !== null;

      if (!isOverDropZone) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleDragOver = (e: globalThis.DragEvent) => {
      // Always prevent default for dragover to allow dropping
      e.preventDefault();
      e.stopPropagation();
    };

    const handleDrop = (e: globalThis.DragEvent) => {
      // Only prevent default if we're not over a designated drop zone
      const target = e.target as HTMLElement;
      const isOverDropZone = target.closest('[data-drop-zone="true"]') !== null;

      if (!isOverDropZone) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    // Add event listeners to document to catch drag events
    document.addEventListener('dragenter', preventDefaults, false);
    document.addEventListener('dragleave', preventDefaults, false);
    document.addEventListener('dragover', handleDragOver, false);
    document.addEventListener('drop', handleDrop, false);

    return () => {
      document.removeEventListener('dragenter', preventDefaults, false);
      document.removeEventListener('dragleave', preventDefaults, false);
      document.removeEventListener('dragover', handleDragOver, false);
      document.removeEventListener('drop', handleDrop, false);
    };
  }, []);

  useEffect(() => {
    const handleFatalError = (_event: IpcRendererEvent, ...args: unknown[]) => {
      const errorMessage = args[0] as string;
      console.error('Encountered a fatal error:', errorMessage);
      setFatalError(errorMessage);
    };
    return window.electron.on('fatal-error', handleFatalError);
  }, []);

  const handleSetView = useEffectEvent((_event: IpcRendererEvent, ...args: unknown[]) => {
    const newView = args[0] as View;
    const section = args[1] as string | undefined;

    if (section && newView === 'settings') {
      navigate(`/settings?section=${section}`);
    } else {
      navigate(`/${newView}`);
    }
  });

  useEffect(() => {
    const handleFocusInput = (_event: IpcRendererEvent, ..._args: unknown[]) => {
      const inputField = document.querySelector('input[type="text"], textarea') as HTMLInputElement;
      if (inputField) {
        inputField.focus();
      }
    };
    return window.electron.on('focus-input', handleFocusInput);
  }, []);

  // Handle initial message from launcher
  const isProcessingRef = useRef(false);

  const handleSetInitialMessage = useEffectEvent((_event: IpcRendererEvent, ...args: unknown[]) => {
    const initialMessage = args[0] as string;
    const options = (args[1] as { noAutoSubmit?: boolean } | undefined) || {};

    if (initialMessage && !isProcessingRef.current) {
      isProcessingRef.current = true;
      // A link from outside may only fill in the message box; sending stays with the person.
      if (options.noAutoSubmit) navigate('/pair', { state: { draft: initialMessage } });
      else navigate('/pair', { state: { initialMessage: { msg: initialMessage, images: [] } } });
      setTimeout(() => {
        isProcessingRef.current = false;
      }, 1000);
    }
  });

  useEffect(() => {
    const unsubscribeSetView = window.electron.on('set-view', (...args) => handleSetView(...args));
    const unsubscribeNewChat = window.electron.on('new-chat', () => startThread());
    const unsubscribeInitialMessage = window.electron.on('set-initial-message', (...args) =>
      handleSetInitialMessage(...args)
    );
    return () => {
      unsubscribeSetView();
      unsubscribeNewChat();
      unsubscribeInitialMessage();
    };
  }, []);

  useEffect(() => {
    try {
      window.electron.reactReady();
    } catch (error) {
      console.error('Error sending reactReady:', error);
      setFatalError(`React ready notification failed: ${errorMessage(error, 'Unknown error')}`);
    }
  }, []);

  // A click on a desktop notification opens the job it is about.
  useEffect(() => window.electron.brandy.onOpenRoute((route) => void navigate(route)), [navigate]);

  // Register platform event handlers for app lifecycle management
  useEffect(() => {
    return registerPlatformEventHandlers();
  }, []);

  if (fatalError) {
    return <ErrorUI error={errorMessage(fatalError)} />;
  }

  return (
    <>
      <PageViewTracker />
      <ToastContainer
        aria-label="Toast notifications"
        toastClassName={() => 'b-note-box'}
        style={{ width: '380px', top: 52, zIndex: 10002 }}
        position="top-right"
        autoClose={4000}
        closeOnClick
        pauseOnHover
      />
      <div className="relative w-screen h-screen overflow-hidden flex flex-col">
        {OWN_WINDOW_ROUTES.includes(shown.pathname) && <div className="titlebar-drag-region" />}
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
          <Routes location={shown}>
            <Route path="launcher" element={<LauncherView />} />
            <Route path="standalone-app" element={<StandaloneAppView />} />
            <Route
              path="/"
              element={
                <StartGuard>
                  <ChatProvider chat={chat} setChat={setChat} contextKey="hub">
                    <AppLayout
                      activeSessions={activeSessions}
                      mainDraft={mainDraft}
                      threadDraft={threadDraft}
                      liveVoice={liveVoice}
                      settings={
                        inSettings && <SettingsWindow location={location} behind={behind} />
                      }
                    />
                  </ChatProvider>
                </StartGuard>
              }
            >
              {/* The main chat and the open thread stay mounted in the layout. */}
              <Route index element={null} />
              <Route
                path="pair"
                element={
                  <PairRouteWrapper
                    activeSessions={activeSessions}
                    setActiveSessions={setActiveSessions}
                  />
                }
              />
              <Route path="chats" element={<GeneralChats />} />

              <Route path="assistant" element={null} />
              <Route path="projects" element={<ProjectsView />} />
              <Route path="library" element={<LibraryView />} />
              <Route path="plugins" element={<PluginsView />} />
              <Route path="plugins/upload" element={<UploadPage />} />
              <Route path="plugins/connector/:name" element={<ConnectorPage />} />
              <Route path="plugins/plugin/:name" element={<PluginPage />} />
              <Route path="extensions" element={<ToPlugins show="connectors" />} />
              <Route path="sessions" element={<ToTab tab="threads" />} />
              <Route path="schedules" element={<ToTab tab="scheduled" />} />
              <Route path="skills" element={<ToPlugins show="skills" />} />
              <Route path="skills/edit" element={<SkillBuilder />} />
              <Route path="agents" element={<AgentsView />} />
              <Route path="workflows" element={<WorkflowsView />} />
              <Route path="workflows/edit" element={<WorkflowBuilder />} />
              <Route path="automations" element={<ToTab tab="scheduled" />} />
              <Route path="connections" element={<ToPlugins show="connectors" />} />
              <Route path="tools" element={<ToPlugins show="connectors" />} />
              <Route path="files" element={<ToTab tab="context" />} />
              <Route path="brand" element={<BrandView />} />
              {Object.entries(MOVED).map(([path, section]) => (
                <Route
                  key={path}
                  path={path}
                  element={<Navigate to={`/settings?section=${section}`} replace />}
                />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </div>
      </div>
    </>
  );
}

export default function App() {
  useEffect(followAppearance, []);
  return (
    <ThemeProvider>
      <FeaturesProvider>
        <ModelAndProviderProvider>
          <HashRouter>
            <AppInner />
            <DownloadHost />
            <ClosingHost />
            <SignInHost />
            <AccountHost />
            <WriteToUs />
            <LockHost />
            <TeamHost />
            <ReminderHost />
            <AppsHost />
            <OutsideHost />
            <ErasedNote />
            <UpdatedNote />
          </HashRouter>
        </ModelAndProviderProvider>
      </FeaturesProvider>
    </ThemeProvider>
  );
}
