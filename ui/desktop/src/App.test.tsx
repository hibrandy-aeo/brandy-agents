import userEvent from '@testing-library/user-event';
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { EventEmitter } from 'node:events';
import { screen, render, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AppInner, PairRouteWrapper, resolveSessionInitialMessage } from './App';
import { IntlTestWrapper } from './i18n/test-utils';
import { FeaturesProvider } from './contexts/FeaturesContext';
import { reconnectAcpAfterSystemResume } from './acp/acpConnection';
import { AppEvents } from './constants/events';
import { createSession } from './sessions';
import { acpChatSessionActions, acpChatSessionStore } from './acp/chatSessionStore';
import type { Session } from './types/session';

const mockToastError = vi.hoisted(() => vi.fn());

// Set up globals for jsdom
Object.defineProperty(window, 'location', {
  value: {
    hash: '',
    search: '',
    href: 'http://localhost:3000',
    origin: 'http://localhost:3000',
    pathname: '/',
  },
  writable: true,
});

Object.defineProperty(window, 'history', {
  value: {
    replaceState: vi.fn(),
    state: null,
  },
  writable: true,
});

vi.mock('./utils/costDatabase', () => ({
  initializeCostDatabase: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./acp/sessions', () => ({
  acpListSessions: vi.fn().mockResolvedValue({ sessions: [], nextCursor: null }),
  acpDeleteSession: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./sessions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sessions')>()),
  fetchSessionDetails: vi
    .fn()
    .mockResolvedValue({ sessionId: 'test', messages: [], metadata: { description: '' } }),
  generateSessionId: vi.fn(),
  createSession: vi.fn(),
}));

vi.mock('./acp/capabilities', () => ({
  getAcpFeatureCapabilities: vi.fn().mockResolvedValue({ localInference: true }),
}));

vi.mock('./acp/acpConnection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./acp/acpConnection')>()),
  reconnectAcpAfterSystemResume: vi.fn(),
}));

// Mock the ACP providers module used by StartGuard so it doesn't try to
// open a real ACP client connection during tests. Returning null defaults
// keeps the app in the "brand new" (no provider configured) first start.
vi.mock('./acp/providers', () => ({
  acpReadDefaults: vi.fn().mockResolvedValue({ providerId: null, modelId: null }),
  acpSaveDefaults: vi.fn().mockResolvedValue(undefined),
  acpListProviderDetails: vi.fn().mockResolvedValue([]),
  acpListCatalogProviderDetails: vi.fn().mockResolvedValue([]),
}));

// Mock the ConfigContext module
vi.mock('./components/ConfigContext', () => ({
  useConfig: () => ({
    read: vi.fn().mockResolvedValue(null),
    update: vi.fn(),
    getExtensions: vi.fn().mockReturnValue([]),
    addExtension: vi.fn(),
    updateExtension: vi.fn(),
    createProviderDefaults: vi.fn(),
  }),
  ConfigProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock other components to simplify testing
vi.mock('./components/ErrorBoundary', () => ({
  ErrorUI: ({ error }: { error: Error }) => <div>Error: {error.message}</div>,
}));

vi.mock('./components/ModelAndProviderContext', () => {
  const value = {
    provider: null,
    model: null,
    getCurrentModelAndProvider: vi.fn(),
    getFallbackModelAndProvider: vi.fn(async () => ({ provider: '', model: '' })),
    refreshCurrentModelAndProvider: vi.fn(async () => undefined),
    setCurrentModelAndProvider: vi.fn(),
  };
  return {
    ModelAndProviderProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useModelAndProvider: () => value,
  };
});

vi.mock('./contexts/ChatContext', () => ({
  ChatProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useChatContext: () => ({
    chat: {
      id: 'test-id',
      name: 'Test Chat',
      messages: [],
      recipe: null,
    },
    setChat: vi.fn(),
    setPairChat: vi.fn(), // Keep this from HEAD
    resetChat: vi.fn(),
    hasActiveSession: false,
    setRecipe: vi.fn(),
    clearRecipe: vi.fn(),
    contextKey: 'hub',
  }),
  DEFAULT_CHAT_TITLE: 'New Chat', // Keep this from HEAD
}));

vi.mock('react-toastify', () => ({
  ToastContainer: () => null,
  toast: {
    error: mockToastError,
  },
}));

// Create mocks that we can track and configure per test
const mockNavigate = vi.fn();
const mockUseNavigate = vi.fn(() => mockNavigate);
const mockSearchParams = new URLSearchParams();
const mockSetSearchParams = vi.fn();
let mockLocation = { state: null, pathname: '/', search: '' };

// Mock react-router to avoid HashRouter issues in tests
vi.mock('react-router', () => ({
  HashRouter: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Routes: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Route: ({ element }: { element: React.ReactNode }) => element,
  useNavigate: () => mockUseNavigate(),
  useLocation: () => mockLocation,
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
  Outlet: () => null,
  Navigate: () => null,
}));

// Mock electron API
const mockElectron = {
  getConfig: vi.fn().mockReturnValue({
    GOOSE_WORKING_DIR: '/test/dir',
  }),
  logInfo: vi.fn(),
  on: vi.fn<typeof window.electron.on>(() => () => {}),
  reactReady: vi.fn(),
  platform: 'darwin',
  getIsFullScreen: vi.fn().mockResolvedValue(false),
  createChatWindow: vi.fn(),
  getSetting: vi.fn().mockResolvedValue(null),
  setSetting: vi.fn().mockResolvedValue(undefined),
  brandy: {
    ram: {
      isTight: vi.fn(async () => false),
      restModel: vi.fn(async () => {}),
      onMakeRoom: vi.fn(() => () => {}),
    },
    onOpenRoute: vi.fn(() => () => {}),
    models: {
      state: vi.fn().mockRejectedValue(new Error('no drives in tests')),
      computer: vi.fn().mockRejectedValue(new Error('no computer in tests')),
      onLive: vi.fn(() => () => {}),
    },
    data: { removed: vi.fn().mockResolvedValue(null) },
    updates: { state: vi.fn().mockResolvedValue(null), onChange: vi.fn(() => () => {}) },
  },
};

// Mock appConfig
const mockAppConfig = {
  get: vi.fn((key: string): string | null => {
    if (key === 'GOOSE_WORKING_DIR') return '/test/dir';
    return null;
  }),
};

// Attach mocks to window
(window as any).electron = mockElectron;
(window as any).appConfig = mockAppConfig;

// Mock matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

function AppInnerTestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <IntlTestWrapper>
      <FeaturesProvider>{children}</FeaturesProvider>
    </IntlTestWrapper>
  );
}

describe('App Component - Brand New State', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockElectron.on.mockReset();
    mockUseNavigate.mockReturnValue(mockNavigate);
    mockSetSearchParams.mockClear();
    mockLocation.pathname = '/';
    mockLocation.search = '';
    mockAppConfig.get.mockImplementation((key: string): string | null => {
      if (key === 'GOOSE_WORKING_DIR') return '/test/dir';
      return null;
    });

    // Reset search params
    mockSearchParams.forEach((_, key) => {
      mockSearchParams.delete(key);
    });

    window.location.hash = '';
    window.location.search = '';
    window.location.pathname = '/';
  });

  afterEach(() => {
    vi.clearAllMocks();
    acpChatSessionActions.deleteSnapshot('website');
    acpChatSessionActions.deleteSnapshot('payments');
  });

  it('should redirect to "/" when app is brand new (no provider configured)', async () => {
    // Mock no provider configured
    mockElectron.getConfig.mockReturnValue({
      GOOSE_DEFAULT_PROVIDER: null,
      GOOSE_DEFAULT_MODEL: null,
    });

    render(<AppInner />, { wrapper: AppInnerTestWrapper });

    // Wait for initialization
    await waitFor(() => {
      expect(mockElectron.reactReady).toHaveBeenCalled();
    });

    // The app should initialize without any navigation calls since we're already at "/"
    // No navigate calls should be made when no provider is configured
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('should handle deep links correctly when app is brand new', async () => {
    // Mock no provider configured
    mockElectron.getConfig.mockReturnValue({
      GOOSE_DEFAULT_PROVIDER: null,
      GOOSE_DEFAULT_MODEL: null,
    });

    // Set up search params to simulate view=settings deep link
    mockSearchParams.set('view', 'settings');

    render(<AppInner />, { wrapper: AppInnerTestWrapper });

    // Wait for initialization
    await waitFor(() => {
      expect(mockElectron.reactReady).toHaveBeenCalled();
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText('Where should the AI run?')).toBeInTheDocument();
  });

  it('should not redirect when provider is configured', async () => {
    // Mock provider configured
    mockElectron.getConfig.mockReturnValue({
      GOOSE_DEFAULT_PROVIDER: 'openai',
      GOOSE_DEFAULT_MODEL: 'gpt-4',
    });

    render(<AppInner />, { wrapper: AppInnerTestWrapper });

    // Wait for initialization
    await waitFor(() => {
      expect(mockElectron.reactReady).toHaveBeenCalled();
    });

    // Should not navigate anywhere since provider is configured and we're already at "/"
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('gives the text back when the thread could not start', async () => {
    mockLocation.state = { initialMessage: { msg: 'Write a post', images: [] } } as never;
    vi.mocked(createSession).mockRejectedValueOnce(new Error('The engine stopped'));

    render(<PairRouteWrapper activeSessions={[]} setActiveSessions={vi.fn()} />, {
      wrapper: AppInnerTestWrapper,
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/pair', {
        replace: true,
        state: { draft: 'Write a post' },
      });
    });
  });

  it('does not bring back a thread that is deleted while it is on screen', () => {
    mockSearchParams.set('resumeSessionId', 'gone');
    const added = vi.fn();
    window.addEventListener(AppEvents.ADD_ACTIVE_SESSION, added);
    const wrapped = (open: { sessionId: string }[]) => (
      <PairRouteWrapper activeSessions={open} setActiveSessions={vi.fn()} />
    );
    const { rerender } = render(wrapped([]), { wrapper: AppInnerTestWrapper });
    expect(added).toHaveBeenCalledOnce();
    rerender(wrapped([{ sessionId: 'gone' }]));
    rerender(wrapped([]));
    expect(added).toHaveBeenCalledOnce();
    window.removeEventListener(AppEvents.ADD_ACTIVE_SESSION, added);
    mockSearchParams.delete('resumeSessionId');
  });

  it('opens a new thread when the main process emits new-chat', async () => {
    mockLocation.pathname = '/sessions';
    mockElectron.getConfig.mockReturnValue({
      GOOSE_DEFAULT_PROVIDER: 'openai',
      GOOSE_DEFAULT_MODEL: 'gpt-4',
    });

    render(<AppInner />, { wrapper: AppInnerTestWrapper });

    await waitFor(() => {
      expect(mockElectron.reactReady).toHaveBeenCalled();
    });

    const newChatHandler = mockElectron.on.mock.calls.find(
      ([channel]) => channel === 'new-chat'
    )?.[1];
    expect(newChatHandler).toBeDefined();

    newChatHandler?.({} as any);

    expect(mockNavigate).toHaveBeenCalledWith('/pair', { state: { general: true } });
  });

  it('keeps menu listeners stable across navigation and starts a new thread', async () => {
    const ipc = new EventEmitter();
    mockElectron.on.mockImplementation((channel, listener) => {
      ipc.on(channel, listener);
      return () => {
        ipc.removeListener(channel, listener);
      };
    });
    mockLocation.pathname = '/pair';
    mockLocation.search = '?resumeSessionId=website';
    acpChatSessionActions.setSessionMetadata('website', {
      id: 'website',
      working_dir: '/projects/website',
    } as Session);
    acpChatSessionActions.setSessionMetadata('payments', {
      id: 'payments',
      working_dir: '/projects/payments',
    } as Session);

    const { rerender, unmount } = render(<AppInner />, { wrapper: AppInnerTestWrapper });

    await waitFor(() => expect(mockElectron.reactReady).toHaveBeenCalled());

    for (let i = 0; i < 5; i++) {
      for (const pathname of ['/workflows', '/settings', '/']) {
        mockLocation = { state: null, pathname, search: '' };
        mockUseNavigate.mockReturnValue(vi.fn());
        rerender(<AppInner />);
      }
    }

    const navigate = vi.fn();
    mockUseNavigate.mockReturnValue(navigate);
    mockLocation = { state: null, pathname: '/pair', search: '?resumeSessionId=payments' };
    rerender(<AppInner />);
    acpChatSessionActions.setSessionMetadata('payments', {
      id: 'payments',
      working_dir: '/projects/payments/frontend',
    } as Session);

    for (const channel of ['new-chat', 'set-view', 'set-initial-message']) {
      expect(ipc.listenerCount(channel)).toBe(1);
      expect(mockElectron.on.mock.calls.filter(([name]) => name === channel)).toHaveLength(1);
    }

    ipc.emit('new-chat', {});
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/pair', { state: { general: true } });
    expect(acpChatSessionStore.getSnapshot('website')?.session?.working_dir).toBe(
      '/projects/website'
    );

    ipc.emit('set-view', {}, 'settings', 'extensions');
    expect(navigate).toHaveBeenLastCalledWith('/settings?section=extensions');

    unmount();
    expect(ipc.eventNames()).toEqual([]);
  });

  it('should reconnect ACP when the main process emits system-resume', async () => {
    render(<AppInner />, { wrapper: AppInnerTestWrapper });

    await waitFor(() => {
      expect(mockElectron.reactReady).toHaveBeenCalled();
    });

    const systemResumeHandler = mockElectron.on.mock.calls.find(
      ([channel]) => channel === 'system-resume'
    )?.[1];
    expect(systemResumeHandler).toBeDefined();

    systemResumeHandler?.({} as any);

    expect(reconnectAcpAfterSystemResume).toHaveBeenCalledOnce();
  });

  it('should seed recipe sessions with the recipe prompt when no initial message is provided', () => {
    expect(
      resolveSessionInitialMessage(
        {
          recipe: {
            prompt: 'Write a release note for the latest change',
          },
        },
        undefined
      )
    ).toEqual({
      msg: 'Write a release note for the latest change',
      images: [],
    });
  });
});
