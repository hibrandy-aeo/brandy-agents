import Electron, { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { BrandyApi } from './brandy/api';
import type { NewSource } from './brandy/sources';
import type { AcpConnectionInfo } from './gooseServeLeaseRegistry';
import type { GooseApp } from './types/apps';
import type { Settings, SettingKey } from './utils/settings';
import { defaultSettings } from './utils/settings';
import type { OpenExternalUrlResult } from './utils/urlSecurity';

// Mapping from settings keys to their old localStorage keys for lazy migration
const localStorageKeyMap: Partial<Record<SettingKey, string>> = {
  theme: 'theme',
  useSystemTheme: 'use_system_theme',
  responseStyle: 'response_style',
  showPricing: 'show_pricing',
  seenAnnouncementIds: 'seenAnnouncementIds',
};

// Parse localStorage value based on the setting key
function parseLocalStorageValue<K extends SettingKey>(
  key: K,
  rawValue: string
): Settings[K] | null {
  try {
    switch (key) {
      case 'theme':
        return (rawValue === 'dark' || rawValue === 'light' ? rawValue : null) as Settings[K];
      case 'useSystemTheme':
        return (rawValue === 'true') as unknown as Settings[K];
      case 'responseStyle':
        return rawValue as Settings[K];
      case 'showPricing':
        return (rawValue === 'true') as unknown as Settings[K];
      case 'seenAnnouncementIds':
        return JSON.parse(rawValue) as Settings[K];
      default:
        return null;
    }
  } catch {
    return null;
  }
}

interface NotificationData {
  title: string;
  body: string;
}

interface MessageBoxOptions {
  type?: 'none' | 'info' | 'error' | 'question' | 'warning';
  buttons?: string[];
  defaultId?: number;
  title?: string;
  message: string;
  detail?: string;
}

interface MessageBoxResponse {
  response: number;
  checkboxChecked?: boolean;
}

interface SaveDialogOptions {
  title?: string;
  defaultPath?: string;
  buttonLabel?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
  message?: string;
  nameFieldLabel?: string;
  showsTagField?: boolean;
}

interface SaveDialogResponse {
  canceled: boolean;
  filePath?: string;
}

interface FileResponse {
  file: string;
  filePath: string;
  error: string | null;
  found: boolean;
}

const config = JSON.parse(process.argv.find((arg) => arg.startsWith('{')) || '{}');

interface UpdaterEvent {
  event: string;
  data?: unknown;
}

export interface CreateChatWindowOptions {
  query?: string;
  dir?: string;
  version?: string;
  resumeSessionId?: string;
  viewType?: string;
}

// Define the API types in a single place
type ElectronAPI = {
  platform: string;
  /** The copy from the Microsoft Store: Windows updates, starts and removes it. */
  fromStore: boolean;
  arch: string;
  reactReady: () => void;
  getConfig: () => Record<string, unknown>;
  hideWindow: () => void;
  directoryChooser: () => Promise<Electron.OpenDialogReturnValue>;
  createChatWindow: (options?: CreateChatWindowOptions) => void;
  logInfo: (txt: string) => void;
  showNotification: (data: NotificationData) => void;
  showMessageBox: (options: MessageBoxOptions) => Promise<MessageBoxResponse>;
  showSaveDialog: (options: SaveDialogOptions) => Promise<SaveDialogResponse>;
  reloadApp: () => void;
  checkForOllama: () => Promise<boolean>;
  selectFileOrDirectory: (defaultPath?: string) => Promise<string | null>;
  selectImportSessionFile: () => Promise<{
    filePath: string;
    contents: string;
    error?: string;
  } | null>;
  getBinaryPath: (binaryName: string) => Promise<string>;
  readGoosehints: () => Promise<FileResponse>;
  writeGoosehints: (content: string) => Promise<boolean>;
  writeFile: (directory: string, content: string) => Promise<boolean>;
  ensureDirectory: (dirPath: string) => Promise<boolean>;
  listFiles: (dirPath: string, extension?: string) => Promise<string[]>;
  getPathForFile: (file: File) => string;
  setMenuBarIcon: (show: boolean) => Promise<boolean>;
  getMenuBarIconState: () => Promise<boolean>;
  setDockIcon: (show: boolean) => Promise<boolean>;
  getDockIconState: () => Promise<boolean>;
  getSetting: <K extends SettingKey>(key: K) => Promise<Settings[K]>;
  setSetting: <K extends SettingKey>(key: K, value: Settings[K]) => Promise<void>;
  getSecretKey: () => Promise<string | null>;
  getAcpUrl: () => Promise<string | null>;
  getAcpConnectionInfo: () => Promise<AcpConnectionInfo | null>;
  setWakelock: (enable: boolean) => Promise<boolean>;
  getWakelockState: () => Promise<boolean>;
  setSpellcheck: (enable: boolean) => Promise<boolean>;
  getSpellcheckState: () => Promise<boolean>;
  openNotificationsSettings: () => Promise<boolean>;
  isAnyWindowFocused: () => Promise<boolean>;
  getIsFullScreen: () => Promise<boolean>;
  on: (
    channel: string,
    callback: (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
  ) => () => void;
  emit: (channel: string, ...args: unknown[]) => void;
  broadcastThemeChange: (themeData: {
    mode: string;
    useSystemTheme: boolean;
    theme: string;
    tokensUpdated?: boolean;
  }) => void;
  openExternal: (url: string) => Promise<OpenExternalUrlResult>;
  // Update-related functions
  getVersion: () => string;
  checkForUpdates: () => Promise<{ updateInfo: unknown; error: string | null }>;
  downloadUpdate: () => Promise<{ success: boolean; error: string | null }>;
  installUpdate: () => Promise<{ success: boolean; error: string | null }>;
  restartApp: () => void;
  onUpdaterEvent: (callback: (event: UpdaterEvent) => void) => void;
  getUpdateState: () => Promise<{ updateAvailable: boolean; latestVersion?: string } | null>;
  isUsingGitHubFallback: () => Promise<boolean>;
  getAutoDownloadDisabled: () => Promise<boolean>;
  closeWindow: () => void;
  openDirectoryInExplorer: (directoryPath: string) => Promise<boolean>;
  launchApp: (app: GooseApp) => Promise<void>;
  refreshApp: (app: GooseApp) => Promise<void>;
  closeApp: (appName: string) => Promise<void>;
  addRecentDir: (dir: string) => Promise<boolean>;
  listRecentDirs: () => Promise<string[]>;
  createSource: (source: NewSource) => Promise<string>;
  brandyStoreRead: (name: string) => Promise<unknown>;
  brandyStoreWrite: (name: string, value: unknown) => Promise<boolean>;
  exportWorkflow: (name: string, content: string) => Promise<string | null>;
  importWorkflow: () => Promise<string | null>;
  brandy: BrandyApi;
  getGitBranchInfo: (dir: string) => Promise<{ branch: string } | null>;
  listGitBranches: (dir: string) => Promise<string[]>;
  switchGitBranch: (dir: string, branch: string) => Promise<{ success: boolean; error?: string }>;
};

type AppConfigAPI = {
  get: (key: string) => unknown;
  getAll: () => Record<string, unknown>;
};

const listen =
  <T>(channel: string) =>
  (listener: (value: T) => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, value: T) => listener(value);
    ipcRenderer.on(channel, wrapped);
    return () => {
      ipcRenderer.off(channel, wrapped);
    };
  };

const brandyAPI: BrandyApi = {
  apps: {
    state: () => ipcRenderer.invoke('brandy-apps-state'),
    install: (part) => ipcRenderer.invoke('brandy-apps-install', part),
    remove: (part) => ipcRenderer.invoke('brandy-apps-remove', part),
    onChange: listen('brandy-apps-changed'),
  },
  outside: {
    ready: () => ipcRenderer.invoke('brandy-outside-ready'),
    onWork: listen('brandy-outside-work'),
    onLeft: listen('brandy-outside-left'),
    answer: (id, answer) => ipcRenderer.invoke('brandy-outside-answer', id, answer),
    tell: (client, message) => ipcRenderer.invoke('brandy-outside-tell', client, message),
  },
  setTitleBar: (colors) => ipcRenderer.invoke('brandy-title-bar', colors),
  chooseFolder: (title, start) => ipcRenderer.invoke('brandy-choose-folder', title, start),
  defaultFolder: () => ipcRenderer.invoke('brandy-default-folder'),
  generalFolder: () => ipcRenderer.invoke('brandy-general-folder'),
  capture: {
    places: () => ipcRenderer.invoke('brandy-capture-places'),
    take: (id) => ipcRenderer.invoke('brandy-capture-take', id),
    allow: () => ipcRenderer.invoke('brandy-capture-allow'),
  },
  agents: {
    builtIn: () => ipcRenderer.invoke('brandy-agents-built-in'),
    restore: (names) => ipcRenderer.invoke('brandy-agents-restore', names),
  },
  skills: {
    builtIn: () => ipcRenderer.invoke('brandy-skills-built-in'),
    restore: (names) => ipcRenderer.invoke('brandy-skills-restore', names),
    others: () => ipcRenderer.invoke('brandy-skills-others'),
    want: (name, on) => ipcRenderer.invoke('brandy-skills-want', name, on),
    choose: () => ipcRenderer.invoke('brandy-skills-choose'),
    inspect: (paths) => ipcRenderer.invoke('brandy-skills-inspect', paths),
    add: (picks) => ipcRenderer.invoke('brandy-skills-add', picks),
    reveal: (file) => ipcRenderer.invoke('brandy-skills-reveal', file),
  },
  memory: {
    state: () => ipcRenderer.invoke('brandy-memory-state'),
    turn: (on) => ipcRenderer.invoke('brandy-memory-turn', on),
    save: (memory) => ipcRenderer.invoke('brandy-memory-save', memory),
    remove: (ids) => ipcRenderer.invoke('brandy-memory-remove', ids),
    onChange: listen('brandy-memory-changed'),
  },
  data: {
    state: () => ipcRenderer.invoke('brandy-data-state'),
    remove: (kinds, uninstall) => ipcRenderer.invoke('brandy-data-remove', kinds, uninstall),
    removed: () => ipcRenderer.invoke('brandy-data-removed'),
  },
  models: {
    state: () => ipcRenderer.invoke('brandy-models-state'),
    look: (dir) => ipcRenderer.invoke('brandy-models-look', dir),
    use: (dir) => ipcRenderer.invoke('brandy-models-use', dir),
    move: (dir, repos) => ipcRenderer.invoke('brandy-models-move', dir, repos),
    cancelMove: () => ipcRenderer.invoke('brandy-models-cancel'),
    list: () => ipcRenderer.invoke('brandy-models-list'),
    remove: (id) => ipcRenderer.invoke('brandy-models-remove', id),
    sleep: (id) => ipcRenderer.invoke('brandy-models-sleep', id),
    tryCard: (id) => ipcRenderer.invoke('brandy-models-try-card', id),
    settings: (id) => ipcRenderer.invoke('brandy-models-settings', id),
    saveSettings: (id, settings) => ipcRenderer.invoke('brandy-models-save-settings', id, settings),
    computer: () => ipcRenderer.invoke('brandy-models-computer'),
    onLive: listen('brandy-models-live'),
    fetch: (repo, file) => ipcRenderer.invoke('brandy-models-fetch', repo, file),
    fetchState: (repo, file) => ipcRenderer.invoke('brandy-models-fetch-state', repo, file),
    stopFetch: (repo, file) => ipcRenderer.invoke('brandy-models-fetch-stop', repo, file),
    clearUnfinished: () => ipcRenderer.invoke('brandy-models-clear'),
    shareCopies: () => ipcRenderer.invoke('brandy-models-share'),
    onMoveProgress: listen('brandy-move-progress'),
  },
  rules: {
    apply: () => ipcRenderer.invoke('brandy-rules-apply'),
    enforced: () => ipcRenderer.invoke('brandy-rules-enforced'),
    asks: () => ipcRenderer.invoke('brandy-asks'),
    answer: (id, allow) => ipcRenderer.invoke('brandy-ask-answer', id, allow),
    drop: (sessionId) => ipcRenderer.invoke('brandy-asks-drop', sessionId),
    log: () => ipcRenderer.invoke('brandy-guard-log'),
    onAsks: listen('brandy-asks-changed'),
  },
  files: {
    list: () => ipcRenderer.invoke('brandy-files-list'),
    choose: () => ipcRenderer.invoke('brandy-files-choose'),
    read: (file) => ipcRenderer.invoke('brandy-files-read', file),
    open: (file) => ipcRenderer.invoke('brandy-files-open', file),
    reveal: (file) => ipcRenderer.invoke('brandy-files-reveal', file),
    trash: (file) => ipcRenderer.invoke('brandy-files-trash', file),
    add: (folder, paths) => ipcRenderer.invoke('brandy-files-add', folder, paths),
    give: (paths) => ipcRenderer.invoke('brandy-files-give', paths),
    newFolder: (parent, name) => ipcRenderer.invoke('brandy-files-new-folder', parent, name),
    room: () => ipcRenderer.invoke('brandy-files-room'),
    save: (document) => ipcRenderer.invoke('brandy-files-save', document),
    saveResults: (folder, documents, brandId) =>
      ipcRenderer.invoke('brandy-files-results', folder, documents, brandId),
  },
  projects: {
    chooseFiles: () => ipcRenderer.invoke('brandy-projects-choose'),
    make: (brandId, name, paths) =>
      ipcRenderer.invoke('brandy-projects-make', brandId, name, paths),
  },
  artifacts: {
    list: () => ipcRenderer.invoke('brandy-artifacts'),
    forgetChat: (session) => ipcRenderer.invoke('brandy-artifacts-forget', session),
    onChange: listen('brandy-artifacts-changed'),
  },
  team: {
    onRequest: listen('brandy-team-request'),
    answer: (id, reply) => ipcRenderer.invoke('brandy-team-answer', id, reply),
  },
  plugins: {
    inspect: (source, only) => ipcRenderer.invoke('brandy-plugins-inspect', source, only),
    install: (stage, ids) => ipcRenderer.invoke('brandy-plugins-install', stage, ids),
    list: () => ipcRenderer.invoke('brandy-plugins-list'),
    remove: (name) => ipcRenderer.invoke('brandy-plugins-remove', name),
    choose: () => ipcRenderer.invoke('brandy-plugins-choose'),
    sort: (paths) => ipcRenderer.invoke('brandy-plugins-sort', paths),
    files: (name) => ipcRenderer.invoke('brandy-plugins-files', name),
    save: (plugin, before) => ipcRenderer.invoke('brandy-plugins-save', plugin, before),
    markets: () => ipcRenderer.invoke('brandy-markets'),
    addMarket: (source) => ipcRenderer.invoke('brandy-markets-add', source),
    removeMarket: (source) => ipcRenderer.invoke('brandy-markets-remove', source),
  },
  backup: {
    save: () => ipcRenderer.invoke('brandy-backup-save'),
    restore: () => ipcRenderer.invoke('brandy-backup-restore'),
  },
  updates: {
    state: () => ipcRenderer.invoke('brandy-updates-state'),
    onChange: listen('brandy-updates-changed'),
    look: () => ipcRenderer.invoke('brandy-updates-look'),
    fetch: () => ipcRenderer.invoke('brandy-updates-fetch'),
    stop: () => ipcRenderer.invoke('brandy-updates-stop'),
    install: () => ipcRenderer.invoke('brandy-updates-install'),
    seen: () => ipcRenderer.invoke('brandy-updates-seen'),
    reveal: () => ipcRenderer.invoke('brandy-updates-reveal'),
    change: (settings) => ipcRenderer.invoke('brandy-updates-change', settings),
  },
  signIns: {
    ended: () => ipcRenderer.invoke('brandy-sign-ins-ended'),
    onEnded: listen('brandy-sign-ins-changed'),
    onPutBack: listen('brandy-sign-ins-put-back'),
  },
  logins: {
    canSave: () => ipcRenderer.invoke('brandy-logins-can-save'),
    list: () => ipcRenderer.invoke('brandy-logins-list'),
    save: (login) => ipcRenderer.invoke('brandy-logins-save', login),
    remove: (id) => ipcRenderer.invoke('brandy-logins-remove', id),
    copyPassword: (id) => ipcRenderer.invoke('brandy-logins-copy', id),
    letAgents: (id, may) => ipcRenderer.invoke('brandy-logins-let-agents', id, may),
  },
  lock: {
    atStart: ipcRenderer.sendSync('brandy-lock-at-start'),
    onChange: listen('brandy-lock-changed'),
    isThere: () => ipcRenderer.invoke('brandy-lock-is-there'),
    change: (settings) => ipcRenderer.invoke('brandy-lock-change', settings),
    now: () => ipcRenderer.invoke('brandy-lock-now'),
    unlock: () => ipcRenderer.invoke('brandy-lock-unlock'),
    openWindowsSettings: () => ipcRenderer.invoke('brandy-lock-windows-settings'),
  },
  browser: {
    state: () => ipcRenderer.invoke('brandy-browser'),
    onChange: listen('brandy-browser-changed'),
    onWish: listen('brandy-browser-wish'),
    open: (address) => ipcRenderer.invoke('brandy-browser-open', address),
    go: (id, typed) => ipcRenderer.invoke('brandy-browser-go', id, typed),
    move: (id, move) => ipcRenderer.invoke('brandy-browser-move', id, move),
    share: (id, shared) => ipcRenderer.invoke('brandy-browser-share', id, shared),
    place: (box) => ipcRenderer.invoke('brandy-browser-place', box),
    picture: (id) => ipcRenderer.invoke('brandy-browser-picture', id),
    clear: () => ipcRenderer.invoke('brandy-browser-clear'),
    logins: (id) => ipcRenderer.invoke('brandy-browser-logins', id),
    fillIn: (id, login) => ipcRenderer.invoke('brandy-browser-fill-in', id, login),
  },
  terminals: {
    list: () => ipcRenderer.invoke('brandy-terminals'),
    onChange: listen('brandy-terminals-changed'),
    open: (placeId) => ipcRenderer.invoke('brandy-terminal-open', placeId),
    look: (id) => ipcRenderer.invoke('brandy-terminal-look', id),
    onPart: listen('brandy-terminal-part'),
    write: (id, data) => ipcRenderer.invoke('brandy-terminal-write', id, data),
    resize: (id, cols, rows) => ipcRenderer.invoke('brandy-terminal-resize', id, cols, rows),
    drew: (id, upTo) => ipcRenderer.invoke('brandy-terminal-drew', id, upTo),
    close: (id) => ipcRenderer.invoke('brandy-terminal-close', id),
  },
  account: {
    state: () => ipcRenderer.invoke('brandy-account-state'),
    look: () => ipcRenderer.invoke('brandy-account-look'),
    onChange: listen('brandy-account-changed'),
    connect: (need) => ipcRenderer.invoke('brandy-account-connect', need),
    openAgain: () => ipcRenderer.invoke('brandy-account-open-again'),
    cancel: () => ipcRenderer.invoke('brandy-account-cancel'),
    refresh: () => ipcRenderer.invoke('brandy-account-refresh'),
    setUpdates: (updates) => ipcRenderer.invoke('brandy-account-updates', updates),
    signOut: () => ipcRenderer.invoke('brandy-account-sign-out'),
  },
  background: {
    get: () => ipcRenderer.invoke('brandy-background-get'),
    set: (settings) => ipcRenderer.invoke('brandy-background-set', settings),
    onClosing: listen('brandy-closing'),
    listen: () => ipcRenderer.invoke('brandy-background-listen'),
    close: (choice, remember) => ipcRenderer.invoke('brandy-background-close', choice, remember),
  },
  windowsPage: (page) => ipcRenderer.invoke('brandy-windows-page', page),
  sharedToolsRun: () => ipcRenderer.invoke('brandy-shared-tools-run'),
  ram: {
    use: () => ipcRenderer.invoke('brandy-ram-use'),
    saves: () => ipcRenderer.invoke('brandy-ram-saves'),
    setSaves: (save) => ipcRenderer.invoke('brandy-ram-set-saves', save),
    isTight: () => ipcRenderer.invoke('brandy-ram-tight'),
    restModel: () => ipcRenderer.invoke('brandy-ram-rest-model'),
    onMakeRoom: listen('brandy-ram-make-room'),
  },
  openOwnFolder: (folder) => ipcRenderer.invoke('brandy-open-own-folder', folder),
  firstName: () => ipcRenderer.invoke('brandy-first-name'),
  openPrivacyNote: () => ipcRenderer.invoke('brandy-open-privacy-note'),
  readSite: (address) => ipcRenderer.invoke('brandy-read-site', address),
  look: {
    get: (brandId) => ipcRenderer.invoke('brandy-look-get', brandId),
    set: (brandId, patch) => ipcRenderer.invoke('brandy-look-set', brandId, patch),
    fromSite: (brandId, address) => ipcRenderer.invoke('brandy-look-site', brandId, address),
    chooseLogo: (brandId) => ipcRenderer.invoke('brandy-look-logo', brandId),
  },
  keyRefusal: (service, key) => ipcRenderer.invoke('brandy-key-refusal', service, key),
  serviceFacts: () => ipcRenderer.invoke('brandy-service-facts'),
  usage: () => ipcRenderer.invoke('brandy-usage'),
  chatgpt: {
    state: () => ipcRenderer.invoke('brandy-chatgpt-state'),
    onChange: listen('brandy-chatgpt-changed'),
    connect: (another) => ipcRenderer.invoke('brandy-chatgpt-connect', another),
    cancel: () => ipcRenderer.invoke('brandy-chatgpt-cancel'),
    signOut: () => ipcRenderer.invoke('brandy-chatgpt-sign-out'),
    use: (sessionId) => ipcRenderer.invoke('brandy-chatgpt-use', sessionId),
  },
  cloud: {
    state: () => ipcRenderer.invoke('brandy-cloud-state'),
    onChange: listen('brandy-cloud-changed'),
    onStandIn: listen('brandy-cloud-stand-in'),
    connect: () => ipcRenderer.invoke('brandy-cloud-connect'),
    cancel: () => ipcRenderer.invoke('brandy-cloud-cancel'),
    refresh: () => ipcRenderer.invoke('brandy-cloud-refresh'),
    signOut: () => ipcRenderer.invoke('brandy-cloud-sign-out'),
  },
  claude: {
    state: () => ipcRenderer.invoke('brandy-claude-state'),
    look: () => ipcRenderer.invoke('brandy-claude-look'),
    onChange: listen('brandy-claude-changed'),
    connect: () => ipcRenderer.invoke('brandy-claude-connect'),
    cancel: () => ipcRenderer.invoke('brandy-claude-cancel'),
    gauge: (sessionId) => ipcRenderer.invoke('brandy-claude-gauge', sessionId),
    names: () => ipcRenderer.invoke('brandy-claude-names'),
  },
  plans: {
    states: () => ipcRenderer.invoke('brandy-plan-states'),
    onChange: listen('brandy-plans-changed'),
    connect: (kind) => ipcRenderer.invoke('brandy-plan-connect', kind),
    cancel: (kind) => ipcRenderer.invoke('brandy-plan-cancel', kind),
    signOut: (kind) => ipcRenderer.invoke('brandy-plan-sign-out', kind),
  },
  chrome: {
    state: () => ipcRenderer.invoke('brandy-chrome-state'),
    onChange: listen('brandy-chrome-changed'),
    connect: () => ipcRenderer.invoke('brandy-chrome-connect'),
    disconnect: () => ipcRenderer.invoke('brandy-chrome-disconnect'),
    getExtension: () => ipcRenderer.invoke('brandy-chrome-extension'),
    askFirst: (on) => ipcRenderer.invoke('brandy-chrome-ask-first', on),
    forgetSite: (site) => ipcRenderer.invoke('brandy-chrome-forget', site),
  },
  onWebSearch: listen('brandy-web-search'),
  searchRegistry: (query) => ipcRenderer.invoke('brandy-registry', query),
  registerApp: (serverUrl) => ipcRenderer.invoke('brandy-register-app', serverUrl),
  notify: (note) => ipcRenderer.invoke('brandy-notify', note),
  onOpenRoute: listen('brandy-open-route'),
};

const electronAPI: ElectronAPI = {
  platform: process.platform,
  fromStore: process.windowsStore === true,
  arch: process.arch,
  closeWindow: () => ipcRenderer.send('close-window'),
  reactReady: () => ipcRenderer.send('react-ready'),
  getConfig: () => {
    if (!config || Object.keys(config).length === 0) {
      console.warn(
        'No config provided by main process. This may indicate an initialization issue.'
      );
    }
    return config;
  },
  hideWindow: () => ipcRenderer.send('hide-window'),
  directoryChooser: () => ipcRenderer.invoke('directory-chooser'),
  createChatWindow: (options?: CreateChatWindowOptions) =>
    ipcRenderer.send('create-chat-window', options || {}),
  logInfo: (txt: string) => ipcRenderer.send('logInfo', txt),
  showNotification: (data: NotificationData) => ipcRenderer.send('notify', data),
  showMessageBox: (options: MessageBoxOptions) => ipcRenderer.invoke('show-message-box', options),
  showSaveDialog: (options: SaveDialogOptions) => ipcRenderer.invoke('show-save-dialog', options),
  reloadApp: () => ipcRenderer.send('reload-app'),
  checkForOllama: () => ipcRenderer.invoke('check-ollama'),

  selectFileOrDirectory: (defaultPath?: string) =>
    ipcRenderer.invoke('select-file-or-directory', defaultPath),
  selectImportSessionFile: () => ipcRenderer.invoke('select-import-session-file'),
  getBinaryPath: (binaryName: string) => ipcRenderer.invoke('get-binary-path', binaryName),
  readGoosehints: () => ipcRenderer.invoke('read-goosehints'),
  writeGoosehints: (content: string) => ipcRenderer.invoke('write-goosehints', content),
  writeFile: (filePath: string, content: string) =>
    ipcRenderer.invoke('write-file', filePath, content),
  ensureDirectory: (dirPath: string) => ipcRenderer.invoke('ensure-directory', dirPath),
  listFiles: (dirPath: string, extension?: string) =>
    ipcRenderer.invoke('list-files', dirPath, extension),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  setMenuBarIcon: (show: boolean) => ipcRenderer.invoke('set-menu-bar-icon', show),
  getMenuBarIconState: () => ipcRenderer.invoke('get-menu-bar-icon-state'),
  setDockIcon: (show: boolean) => ipcRenderer.invoke('set-dock-icon', show),
  getDockIconState: () => ipcRenderer.invoke('get-dock-icon-state'),
  getSetting: async <K extends SettingKey>(key: K): Promise<Settings[K]> => {
    try {
      // Check for localStorage value first (lazy migration)
      const localStorageKey = localStorageKeyMap[key];
      if (localStorageKey) {
        const rawValue = localStorage.getItem(localStorageKey);
        if (rawValue !== null) {
          const parsed = parseLocalStorageValue(key, rawValue);
          if (parsed !== null) {
            return parsed;
          }
        }
      }
      return await ipcRenderer.invoke('get-setting', key);
    } catch (error) {
      console.error(`Failed to get setting '${key}', using default`, error);
      return defaultSettings[key];
    }
  },
  setSetting: async <K extends SettingKey>(key: K, value: Settings[K]): Promise<void> => {
    // Clear any localStorage version when writing
    const localStorageKey = localStorageKeyMap[key];
    if (localStorageKey) {
      localStorage.removeItem(localStorageKey);
    }
    return ipcRenderer.invoke('set-setting', key, value);
  },
  getSecretKey: () => ipcRenderer.invoke('get-secret-key'),
  getAcpUrl: () => ipcRenderer.invoke('get-acp-url'),
  getAcpConnectionInfo: () => ipcRenderer.invoke('get-acp-connection-info'),
  setWakelock: (enable: boolean) => ipcRenderer.invoke('set-wakelock', enable),
  getWakelockState: () => ipcRenderer.invoke('get-wakelock-state'),
  setSpellcheck: (enable: boolean) => ipcRenderer.invoke('set-spellcheck', enable),
  getSpellcheckState: () => ipcRenderer.invoke('get-spellcheck-state'),
  openNotificationsSettings: () => ipcRenderer.invoke('open-notifications-settings'),
  isAnyWindowFocused: () => ipcRenderer.invoke('is-any-window-focused'),
  getIsFullScreen: () => ipcRenderer.invoke('get-is-fullscreen'),
  on: (
    channel: string,
    callback: (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
  ) => {
    const listener: typeof callback = (event, ...args) => callback(event, ...args);
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  },
  emit: (channel: string, ...args: unknown[]) => {
    ipcRenderer.emit(channel, ...args);
  },
  broadcastThemeChange: (themeData: {
    mode: string;
    useSystemTheme: boolean;
    theme: string;
    tokensUpdated?: boolean;
  }) => {
    ipcRenderer.send('broadcast-theme-change', themeData);
  },
  openExternal: (url: string): Promise<OpenExternalUrlResult> => {
    return ipcRenderer.invoke('open-external', url);
  },
  getVersion: (): string => {
    return config.GOOSE_VERSION || ipcRenderer.sendSync('get-app-version') || '';
  },
  checkForUpdates: (): Promise<{ updateInfo: unknown; error: string | null }> => {
    return ipcRenderer.invoke('check-for-updates');
  },
  downloadUpdate: (): Promise<{ success: boolean; error: string | null }> => {
    return ipcRenderer.invoke('download-update');
  },
  installUpdate: (): Promise<{ success: boolean; error: string | null }> => {
    return ipcRenderer.invoke('install-update');
  },
  restartApp: (): void => {
    ipcRenderer.send('restart-app');
  },
  onUpdaterEvent: (callback: (event: UpdaterEvent) => void): void => {
    ipcRenderer.on('updater-event', (_event, data) => callback(data));
  },
  getUpdateState: (): Promise<{ updateAvailable: boolean; latestVersion?: string } | null> => {
    return ipcRenderer.invoke('get-update-state');
  },
  isUsingGitHubFallback: (): Promise<boolean> => {
    return ipcRenderer.invoke('is-using-github-fallback');
  },
  getAutoDownloadDisabled: (): Promise<boolean> => {
    return ipcRenderer.invoke('get-auto-download-disabled');
  },
  openDirectoryInExplorer: (directoryPath: string) =>
    ipcRenderer.invoke('open-directory-in-explorer', directoryPath),
  launchApp: (app: GooseApp) => ipcRenderer.invoke('launch-app', app),
  refreshApp: (app: GooseApp) => ipcRenderer.invoke('refresh-app', app),
  closeApp: (appName: string) => ipcRenderer.invoke('close-app', appName),
  addRecentDir: (dir: string) => ipcRenderer.invoke('add-recent-dir', dir),
  createSource: (source: NewSource) => ipcRenderer.invoke('brandy-create-source', source),
  brandyStoreRead: (name: string) => ipcRenderer.invoke('brandy-store-read', name),
  brandyStoreWrite: (name: string, value: unknown) =>
    ipcRenderer.invoke('brandy-store-write', name, value),
  exportWorkflow: (name: string, content: string) =>
    ipcRenderer.invoke('brandy-export-workflow', name, content),
  importWorkflow: () => ipcRenderer.invoke('brandy-import-workflow'),
  brandy: brandyAPI,
  listRecentDirs: () => ipcRenderer.invoke('list-recent-dirs'),
  getGitBranchInfo: (dir: string) => ipcRenderer.invoke('get-git-branch-info', dir),
  listGitBranches: (dir: string) => ipcRenderer.invoke('list-git-branches', dir),
  switchGitBranch: (dir: string, branch: string) =>
    ipcRenderer.invoke('switch-git-branch', dir, branch),
};

function getAppLocale(): unknown {
  try {
    return ipcRenderer.sendSync('get-app-locale') ?? config.GOOSE_LOCALE;
  } catch {
    return config.GOOSE_LOCALE;
  }
}

const appConfigAPI: AppConfigAPI = {
  get: (key: string) => (key === 'GOOSE_LOCALE' ? getAppLocale() : config[key]),
  getAll: () => ({ ...config, GOOSE_LOCALE: getAppLocale() }),
};

// Expose the APIs
contextBridge.exposeInMainWorld('electron', electronAPI);
contextBridge.exposeInMainWorld('appConfig', appConfigAPI);

// Type declaration for TypeScript
declare global {
  interface Window {
    electron: ElectronAPI;
    appConfig: AppConfigAPI;
  }
}
