import type { IconName } from '../brandy/marks';

export type SettingsSectionId =
  | 'general'
  | 'account'
  | 'security'
  | 'appearance'
  | 'notifications'
  | 'keyboard'
  | 'instructions'
  | 'memory'
  | 'capabilities'
  | 'guardrails'
  | 'models'
  | 'local'
  | 'cloud'
  | 'usage'
  | 'environments'
  | 'desktop'
  | 'voice'
  | 'backup'
  | 'updates'
  | 'advanced';

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  icon: IconName;
  /** What a search finds it by, next to its name. */
  words: string;
  /** It can be seen, but not used yet. */
  soon?: boolean;
}

export const SETTINGS_GROUPS: SettingsSection[][] = [
  [
    {
      id: 'general',
      label: 'General',
      icon: 'settings',
      words:
        'your name thinking cost price help guide manual how to use problem idea privacy licenses version',
    },
    {
      id: 'appearance',
      label: 'Appearance',
      icon: 'palette',
      words:
        'look theme dark light display font text size zoom contrast motion animation width chat code colors',
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: 'bell',
      words: 'tell me sound done needs ok schedule download alert',
    },
    {
      id: 'account',
      label: 'Account',
      icon: 'account',
      words: 'brandy sign in up login email newsletter tips updates two-step 2fa passkey',
    },
    {
      id: 'security',
      label: 'Logins and security',
      icon: 'lock',
      words:
        'app lock windows hello pin fingerprint face password saved logins sign in tools reconnect',
    },
    { id: 'keyboard', label: 'Keyboard', icon: 'keyboard', words: 'shortcuts keys' },
  ],
  [
    {
      id: 'instructions',
      label: 'Personal instructions',
      icon: 'edit',
      words: 'custom instructions preferences every chat about me style',
    },
    {
      id: 'memory',
      label: 'Memory',
      icon: 'memory',
      words: 'remember facts forget learned past chats',
    },
    {
      id: 'capabilities',
      label: 'Capabilities',
      icon: 'tools',
      words:
        'web search chrome browser websites desktop control files teamwork charts small apps tools commands turn on off',
    },
    {
      id: 'guardrails',
      label: 'Guardrails',
      icon: 'shield',
      words: 'rules safety permissions ask approve block spend publish',
    },
  ],
  [
    {
      id: 'models',
      label: 'AI model',
      icon: 'chip',
      words:
        'provider plan sign in chatgpt claude gemini grok api key openai anthropic openrouter usage limit',
    },
    {
      id: 'local',
      label: 'Models on this PC',
      icon: 'drive',
      words: 'local download drive disk storage move folder free',
    },
    {
      id: 'cloud',
      label: 'Brandy Cloud',
      icon: 'cloud',
      words: 'online servers larger models hosting coming soon',
      soon: true,
    },
  ],
  [
    {
      id: 'usage',
      label: 'Usage',
      icon: 'usage',
      words: 'tokens limit limits plan share threads code changes files schedules how much left',
    },
    {
      id: 'environments',
      label: 'Environments',
      icon: 'folder',
      words: 'folders files this computer cloud where agents work access',
    },
    {
      id: 'desktop',
      label: 'Desktop app',
      icon: 'monitor',
      words:
        'background login start tray icon awake keep running computer memory ram close window dock',
    },
    {
      id: 'voice',
      label: 'Voice and writing',
      icon: 'mic',
      words: 'dictation microphone live spelling speech',
    },
  ],
  [
    {
      id: 'backup',
      label: 'My data',
      icon: 'library',
      words: 'backup restore export import move computer delete erase uninstall remove privacy',
    },
    {
      id: 'updates',
      label: 'Updates',
      icon: 'refresh',
      words: 'version new release what is new install',
    },
    {
      id: 'advanced',
      label: 'Advanced',
      icon: 'code',
      words: 'permissions extensions config turns server reset',
    },
  ],
];

export const SETTINGS_SECTIONS = SETTINGS_GROUPS.flat();

/** Names that links and older parts of the app still use. */
const OLD_NAMES: Record<string, SettingsSectionId> = {
  'local-inference': 'local',
  app: 'desktop',
  update: 'updates',
  styles: 'appearance',
  chat: 'advanced',
  modes: 'advanced',
  tools: 'advanced',
  sharing: 'advanced',
  agent: 'advanced',
  auth: 'advanced',
  prompts: 'advanced',
};

export const settingsSection = (name?: string | null): SettingsSectionId =>
  SETTINGS_SECTIONS.find((section) => section.id === name)?.id ??
  OLD_NAMES[name ?? ''] ??
  'general';

/** The groups with only the sections that a search finds. */
export function findSections(words: string): SettingsSection[][] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  return SETTINGS_GROUPS.map((group) =>
    group.filter((section) => {
      const text = `${section.label} ${section.words}`.toLowerCase();
      return wanted.every((word) => text.includes(word));
    })
  ).filter((group) => group.length > 0);
}
