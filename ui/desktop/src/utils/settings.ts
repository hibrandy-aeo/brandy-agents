export type RecentModel = {
  provider: string;
  model: string;
};

export interface ExternalBackendConfig {
  enabled: boolean;
  url: string;
  secret: string;
  certFingerprint?: string;
  workingDir?: string;
}

export interface KeyboardShortcuts {
  focusWindow: string | null;
  quickLauncher: string | null;
  newChat: string | null;
  newChatWindow: string | null;
  openDirectory: string | null;
  settings: string | null;
  find: string | null;
  findNext: string | null;
  findPrevious: string | null;
  alwaysOnTop: string | null;
  toggleNavigation: string | null;
}

export type DefaultKeyboardShortcuts = {
  [K in keyof KeyboardShortcuts]: string;
};

// prettier-ignore
export type LanguageSetting =
  | 'system' | 'en' | 'es' | 'fr' | 'de' | 'it' | 'pt' | 'nl' | 'id' | 'ms' | 'vi'
  | 'hi' | 'ja' | 'ko' | 'ru' | 'tr' | 'zh-CN' | 'zh-TW';

export type ShowThinking = 'always' | 'collapsed' | 'never';

export type NoticeKind = 'needs' | 'done' | 'schedules' | 'reminders' | 'downloads';

/** How the app looks to this user, next to light and dark. */
export interface Appearance {
  font: 'brandy' | 'system' | 'clear';
  answerFont: 'same' | 'serif' | 'clear' | 'mono';
  /** Of the text in a chat, in pixels. */
  textSize: number;
  width: 'narrow' | 'normal' | 'wide';
  /** Of everything, in percent. */
  zoom: number;
  contrast: 'normal' | 'more';
  motion: 'system' | 'less';
  codeTheme: 'brandy' | 'classic' | 'quiet';
  /** The name of a font on this computer. Empty is the one the app picks. */
  codeFont: string;
  codeSize: number;
  codeWraps: boolean;
  /** Whether sending a message brings the user to the end of the chat. */
  jumpToEnd: boolean;
}

export interface Settings {
  // Desktop app settings
  showMenuBarIcon: boolean;
  disableAutoDownload: boolean;
  showDockIcon: boolean;
  enableWakelock: boolean;
  enableNotifications: boolean;
  /** The kinds the user switched off, while notifications are on. */
  mutedNotices: NoticeKind[];
  noticeSound: boolean;
  spellcheckEnabled: boolean;
  // Key is kept as `externalGoosed` for backward compat with persisted user settings.
  externalGoosed: ExternalBackendConfig;
  globalShortcut?: string | null;
  keyboardShortcuts: KeyboardShortcuts;

  // UI preferences (migrated from localStorage)
  theme: 'dark' | 'light';
  useSystemTheme: boolean;
  language: LanguageSetting;
  responseStyle: string;
  showPricing: boolean;
  seenAnnouncementIds: string[];
  recentModels: RecentModel[];
  showThinking: ShowThinking;
  /** How the app greets the user. Null until they say, and then the computer's account is asked. */
  yourName: string | null;
  appearance: Appearance;
}

export type SettingKey = keyof Settings;

export const defaultKeyboardShortcuts: DefaultKeyboardShortcuts = {
  focusWindow: 'CommandOrControl+Alt+B',
  quickLauncher: 'CommandOrControl+Alt+Shift+B',
  newChat: 'CommandOrControl+T',
  newChatWindow: 'CommandOrControl+N',
  openDirectory: 'CommandOrControl+O',
  settings: 'CommandOrControl+,',
  find: 'CommandOrControl+F',
  findNext: 'CommandOrControl+G',
  findPrevious: 'CommandOrControl+Shift+G',
  alwaysOnTop: 'CommandOrControl+Shift+T',
  toggleNavigation: 'CommandOrControl+/',
};

export const defaultAppearance: Appearance = {
  font: 'brandy',
  answerFont: 'same',
  textSize: 15,
  width: 'normal',
  zoom: 100,
  contrast: 'normal',
  motion: 'system',
  codeTheme: 'brandy',
  codeFont: '',
  codeSize: 13,
  codeWraps: false,
  jumpToEnd: true,
};

export const defaultSettings: Settings = {
  // Desktop app settings
  showMenuBarIcon: true,
  disableAutoDownload: false,
  showDockIcon: true,
  enableWakelock: false,
  enableNotifications: true,
  mutedNotices: [],
  noticeSound: true,
  spellcheckEnabled: true,
  keyboardShortcuts: defaultKeyboardShortcuts,
  externalGoosed: {
    enabled: false,
    url: '',
    secret: '',
  },

  // UI preferences
  theme: 'light',
  useSystemTheme: true,
  language: 'system',
  responseStyle: 'concise',
  showPricing: true,
  seenAnnouncementIds: [],
  recentModels: [],
  showThinking: 'collapsed',
  yourName: null,
  appearance: defaultAppearance,
};

export function getKeyboardShortcuts(settings: Settings): KeyboardShortcuts {
  if (!settings.keyboardShortcuts && settings.globalShortcut !== undefined) {
    const focusShortcut = settings.globalShortcut;
    let launcherShortcut: string | null = null;

    if (focusShortcut) {
      if (focusShortcut.includes('Shift')) {
        launcherShortcut = focusShortcut;
      } else {
        launcherShortcut = focusShortcut.replace(/\+([Gg])$/, '+Shift+$1');
      }
    }

    return {
      ...defaultKeyboardShortcuts,
      focusWindow: focusShortcut,
      quickLauncher: launcherShortcut,
    };
  }
  return { ...defaultKeyboardShortcuts, ...settings.keyboardShortcuts };
}
