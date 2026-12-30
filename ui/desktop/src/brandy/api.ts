import type { NoticeKind } from '../utils/settings';
import type { Drive, ModelStorage, MoveProgress } from './modelStorage';

export type { Drive, ModelStorage, MoveProgress };

export type RuleChoice = 'allow' | 'ask' | 'never';
export type RuleKind = 'send' | 'publish' | 'spend' | 'delete' | 'system' | 'outside' | 'command';
/** Also the first visit to a site, and the first use of a saved login. Both are always asked. */
export type AskKind = RuleKind | 'site' | 'login';

export interface Guardrails {
  on: boolean;
  actions: Record<RuleKind, RuleChoice>;
  /** Messages agents may send in a day. 0 means no limit. */
  sendLimit: number;
  blockSecrets: boolean;
  bannedWords: string[];
  blockedSites: string[];
  /** Rules in the user's own words. Agents read them; nothing can enforce free text. */
  notes: string;
}

export const DEFAULT_GUARDRAILS: Guardrails = {
  on: true,
  actions: {
    send: 'ask',
    publish: 'ask',
    spend: 'ask',
    delete: 'ask',
    system: 'ask',
    outside: 'ask',
    command: 'allow',
  },
  sendLimit: 0,
  blockSecrets: true,
  bannedWords: [],
  blockedSites: [],
  notes: '',
};

/** A login without its password, which never leaves the main process. */
export interface SavedLogin {
  id: string;
  site: string;
  /** The user name or email address. */
  name: string;
  at: number;
  /** Agents may sign in with it, without ever seeing the password. */
  forAgents: boolean;
}

/** A tab of the browser in the side panel. */
export interface BrowserTab {
  id: number;
  /** Empty for a new tab. */
  url: string;
  title: string;
  /** A small picture as a data address, or empty. */
  icon: string;
  loading: boolean;
  back: boolean;
  forward: boolean;
  /** The chat of the agent that opened it, or empty. */
  session: string;
  /** The user lets agents work in this tab of theirs. */
  shared: boolean;
  /** An agent does something in it right now. */
  working: boolean;
  problem: BrowserProblem | null;
}
export type BrowserProblem = 'offline' | 'address' | 'unsafe' | 'crashed' | 'other';

export interface BrowserState {
  tabs: BrowserTab[];
  /** The tab that the panel shows. */
  front: number | null;
}
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type BrowserMove = 'back' | 'forward' | 'reload' | 'stop' | 'front' | 'close';
/** What a saved login found on the page to fill in. */
export type LoginFill = 'password' | 'name' | 'moved' | 'none' | 'unclear';
/** What a key press or the menu inside a page asks of the panel. */
export type BrowserWish = { type: 'address' } | { type: 'ask'; id: number; text: string };

/** A terminal in the side panel, in the folder of the brand or project it was opened in. */
export interface Terminal {
  id: string;
  placeId: string;
  folder: string;
  title: string;
  /** Its shell could not start, or ended right away. */
  ended: boolean;
}

/** Something a terminal printed. */
export interface TerminalPart {
  id: string;
  data: string;
  /** How many characters there are with this part. */
  upTo: number;
}

export interface NewLogin {
  id?: string;
  site: string;
  name: string;
  /** Empty to keep the saved one. */
  password: string;
}

export interface LockSettings {
  on: boolean;
  /** Minutes without touching the computer. 0 locks only at the start and with Windows. */
  after: number;
}

export interface LockState extends LockSettings {
  locked: boolean;
  /** Windows Hello was gone, so the lock turned itself off. */
  lost: boolean;
}

export type AccountNeed = 'account' | '2fa';
export type AccountProblem = 'declined' | 'too-late' | 'ended' | 'unreachable';

/** The free Brandy account, one for this app and hibrandy.com. */
export interface AccountState {
  step: 'out' | 'connecting' | 'in';
  email: string;
  name: string;
  twoFactor: 'none' | 'passkey' | 'totp';
  /** A passkey or an authenticator code was used here lately. */
  confirmed: boolean;
  /** The user wants news and tips by email. */
  updates: boolean;
  /** Whether people can have an account yet. */
  open: boolean;
  accountPage: string;
  problem: AccountProblem | null;
}

/** One thing an agent wants to do that waits for the user. */
export interface Ask {
  id: string;
  sessionId: string;
  source: string;
  tool: string;
  kind: AskKind;
  input: Record<string, unknown>;
  at: string;
  until: number;
}

export interface GuardLogEntry {
  at: string;
  sessionId: string;
  source: string;
  tool: string;
  kind: AskKind | '';
  rule?: string;
  decision: 'allow' | 'deny';
  asked: boolean;
  reason?: string;
}

export interface Brand {
  id: string;
  name: string;
  dir: string;
  /** Other folders on this computer that agents may read for this brand. */
  folders?: string[];
  website: string;
  about: string;
  audience: string;
  voice: string;
  facts: string;
  createdAt: string;
}

/** A part of a brand's work with a chat, files and instructions of its own. */
export interface Project {
  id: string;
  /** The brand it is for. */
  brand: string;
  name: string;
  icon: string;
  goal: string;
  instructions: string;
  dir: string;
  /** Other folders on this computer that agents may read for it. */
  folders: string[];
  pinned: boolean;
  createdAt: string;
  openedAt: string;
}

export interface ProjectStore {
  /** Empty while the brand itself is on screen. */
  open: string;
  projects: Project[];
}

/** What the files that agents make look like. Empty values mean Brandy's own colors and no logo. */
export interface Look {
  color: string;
  accent: string;
  /** A picture on this computer. */
  logo: string;
  headline: 'serif' | 'sans';
}

/** `picture` is the logo as a data address. */
export type ShownLook = Look & { picture: string };

export interface BrandStore {
  current: string;
  brands: Brand[];
}

interface LibraryItem {
  path: string;
  name: string;
  /** The folder it is in. Empty for a linked folder, which stands beside the brand's own files. */
  parent: string;
  brandId: string;
  changedAt: number;
}

export interface LibraryFile extends LibraryItem {
  size: number;
}

export interface LibraryFolder extends LibraryItem {
  linked?: boolean;
  /** Its drive is not connected, or it was deleted. */
  away?: boolean;
}

export interface Library {
  files: LibraryFile[];
  folders: LibraryFolder[];
}

export type FileContent =
  | { kind: 'text'; text: string }
  | { kind: 'image'; url: string }
  | { kind: 'pdf' | 'sheets' | 'word'; bytes: Uint8Array }
  | { kind: 'other' };

/** Bytes on a drive. */
export interface Room {
  free: number;
  total: number;
}

export interface ArtifactFile {
  path: string;
  name: string;
  /** Such as "pdf", "docx", "png" or "mp4". */
  type: string;
  width?: number;
  height?: number;
  pages?: number;
  seconds?: number;
}

/** Something an agent made with the app's own tools. */
export interface Artifact {
  id: string;
  title: string;
  kind: 'document' | 'images' | 'video';
  folder: string;
  /** A small picture of it. */
  preview: string;
  files: ArtifactFile[];
  /** The job it was made in. */
  session: string | null;
  madeAt: number;
}

export type TeamTool =
  | 'start_thread'
  | 'message_thread'
  | 'write_to_thread'
  | 'list_threads'
  | 'read_thread'
  | 'schedule_task'
  | 'list_schedules'
  | 'change_schedule'
  | 'delete_schedule'
  | 'resolve_thread'
  | 'set_reminder'
  | 'list_reminders';

/** What the agent who leads a chat asks of the app. */
export interface TeamRequest {
  id: string;
  /** The chat it comes from. */
  session: string | null;
  tool: TeamTool;
  args: Record<string, unknown>;
  until: number;
}

export type TeamReply =
  { text: string; show?: Record<string, unknown>; problem?: undefined } | { problem: string };

export interface ResultDocument {
  title: string;
  text: string;
}

export interface PluginServer {
  name: string;
  type: 'http' | 'program';
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
}

export interface PluginPart {
  name: string;
  description: string;
}

export interface PluginFile {
  path: string;
  /** Empty for pictures, programs and anything too long to read. */
  text: string | null;
  bytes: number;
}

/** A plugin that the user writes in the app. */
export interface OwnPlugin {
  name: string;
  description: string;
  files: { path: string; text: string }[];
}

/** A list of plugins that somebody keeps on GitHub. */
export interface Market {
  source: string;
  name: string;
  owner: string;
  plugins: MarketPlugin[];
}

export interface MarketPlugin extends PluginPart {
  /** Where to get it. */
  source: string;
  /** Its name there, when the address holds more than this one. */
  only?: string;
  author: string;
  category: string;
}

export interface PluginPreview {
  id: string;
  /** Folder inside the staged source. */
  path: string;
  skillPaths: string[];
  name: string;
  description: string;
  version: string;
  author: string;
  homepage: string;
  skills: PluginPart[];
  commands: PluginPart[];
  agents: PluginPart[];
  servers: PluginServer[];
  /** Scripts that run by themselves. The app never takes them over. */
  hasHooks: boolean;
}

export interface InstalledPlugin {
  name: string;
  description: string;
  version: string;
  source: string;
  author: string;
  homepage: string;
  skills: PluginPart[];
  commands: PluginPart[];
  agents: string[];
  servers: PluginServer[];
  hasHooks: boolean;
  /** Made in this app, so the user can change it. */
  own: boolean;
  addedAt: string;
}

export interface RegistryInput {
  name: string;
  description: string;
  secret: boolean;
  required: boolean;
  value: string;
}

export interface RegistryEntry {
  id: string;
  title: string;
  description: string;
  website: string;
  publisher: string;
  type: 'http' | 'program';
  url?: string;
  command?: string;
  args?: string[];
  inputs: RegistryInput[];
}

export interface BuiltIn {
  name: string;
  state: 'original' | 'changed' | 'missing';
}

export interface FoundSkill {
  id: string;
  name: string;
  /** Empty when the file does not say when to use it. */
  description: string;
  instructions: string;
  /** How many files come with it, and how many of those are programs. */
  files: number;
  programs: number;
  /** A skill with this name is already there and would be replaced. */
  taken: boolean;
}

export interface Memory {
  id: string;
  text: string;
  /** Only for work of this brand. Without one it holds for all work. */
  brand?: string;
  at: string;
  by: 'you' | 'agent';
  /** The job it comes from. */
  job?: string;
}

export interface MemoryState {
  on: boolean;
  /** Newest first. */
  items: Memory[];
}

export interface SiteText {
  title: string;
  description: string;
  text: string;
}

export type WhenClosed = 'ask' | 'keep' | 'quit';

export interface BackgroundSettings {
  /** What closing the last window does. */
  whenClosed: WhenClosed;
  openAtLogin: boolean;
}

/** Bytes of the computer's memory, by what they are for. */
export interface RamUse {
  app: number;
  /** The engine and the helpers of open chats. */
  chats: number;
  claude: number;
  model: number;
}

/** A model that is in the models folder. */
export interface LocalModel {
  id: string;
  repo: string;
  file: string;
  size: number;
  seesPictures: boolean;
  /** In memory now. */
  awake: boolean;
  /** How much of it runs on the graphics card while it is awake, from 0 to 1. */
  onCard?: number;
  /** It runs on the processor, because it did not work on the graphics card. */
  offCard: boolean;
  speed?: ModelSpeed;
}

/** Tokens a second, measured on this computer. */
export interface ModelSpeed {
  reads: number;
  writes: number;
}

export interface LocalModelSettings {
  /** How much it keeps in mind, in tokens. Null leaves it to the app. */
  context: number | null;
  /** Thinks before it answers. */
  think: boolean;
  /** Null uses the graphics card when it is a real one. */
  card: boolean | null;
}

/** What a model on this computer does before its first word. */
export interface LocalLive {
  session: string;
  model: string;
  doing: 'waking' | 'reading';
  share: number;
  /** It runs on the processor, because it did not work on the graphics card. */
  offCard: boolean;
}

export interface Card {
  id: string;
  name: string;
  memory: number;
  free: number;
  /** A chip that shares the memory of the computer. */
  shared: boolean;
}

export interface Computer {
  memory: number;
  processor: string;
  card: Card | null;
  /** False where the app has no program to run models with. */
  canRun: boolean;
}

export interface FetchState {
  status: 'running' | 'done' | 'failed' | 'full';
  /** `waiting` is for a connection that is lost and tried again. */
  step: 'connecting' | 'checking' | 'downloading' | 'waiting';
  done: number;
  total: number;
  /** Bytes a second. */
  speed: number;
  error?: string;
}

export type DataKind =
  'memory' | 'brands' | 'jobs' | 'made' | 'keys' | 'settings' | 'models' | 'files';

/** What the app keeps for the user, to pick from when some of it is deleted. */
export interface KeptData {
  sizes: Record<DataKind, number>;
  memories: number;
  brands: string[];
  models: string[];
  /** Files in the folder where agents save when the user picked no other. */
  files: number;
  places: { data: string; models: string; files: string };
  /** Other AI programs keep their models in the same folder. */
  modelsShared: boolean;
  /** The drive with the models is not connected. */
  modelsAway: boolean;
  /** Folders the user picked for a brand themselves. They always stay. */
  ownFolders: string[];
  /** How this copy of the app is removed: by its uninstaller, by Windows, to the bin, or by hand. */
  uninstall: 'installer' | 'store' | 'bin' | 'hand';
}

export interface Erased {
  kinds: DataKind[];
  /** What could not be deleted. */
  left: string[];
}

export interface News {
  version: string;
  date: string;
  items: string[];
}

export interface UpdateState {
  /** The version that runs now. */
  version: string;
  /** A folder or a web address. Empty when the app has no place to look. */
  from: string;
  automatic: boolean;
  looking: boolean;
  lookedAt: number | null;
  problem: 'unreachable' | 'nothing-there' | null;
  /** The newer version, with what is new since this one. */
  next: { version: string; size: number; news: News[] } | null;
  coming: FetchState | null;
  /** The newer version is on this computer and can be installed. */
  ready: boolean;
  /** Bytes that must be free first, when there is too little room. */
  needs: number | null;
  /** The version that did not install. */
  failed: string | null;
  /** The version before, in the first start of a new one. */
  updatedFrom: string | null;
}

/** A screen or a window that a picture can be taken of. */
export interface CapturePlace {
  id: string;
  name: string;
  screen: boolean;
  preview: string;
}

/** What the engine gets wrong about a service that it reaches through this app. */
export interface ServiceFacts {
  /** Where the engine keeps the address. */
  setting: string;
  address: string;
  connected: boolean;
}

export interface ChatGptModel {
  id: string;
  name: string;
  /** How much it takes in, in tokens. */
  room: number;
}

export type ChatGptProblem =
  'declined' | 'not-in-plan' | 'refused' | 'too-late' | 'ended' | 'unreachable';

/** The ChatGPT plan of the user, signed in to with OpenAI. */
export interface ChatGptState {
  step: 'out' | 'connecting' | 'in';
  email: string;
  models: ChatGptModel[];
  problem: ChatGptProblem | null;
}

export interface CloudModel extends ChatGptModel {
  about: string;
}

export interface CloudPlan {
  name: string;
  /** Of what the plan holds until it starts again, in percent. */
  used: number;
  startsAgain: string;
  /** Cancelled, so it does not start again. */
  ending: boolean;
  /** How many jobs may ask at the same time. */
  sideBySide: number;
}

export type CloudProblem = 'declined' | 'too-late' | 'ended' | 'unreachable';

/** Brandy Cloud, our own service for people who want more than their computer can do. */
export interface CloudState {
  step: 'out' | 'connecting' | 'in';
  /** What the user compares with the page in the browser while connecting. */
  code: string;
  codePage: string;
  email: string;
  models: CloudModel[];
  /** Null when this account has none. */
  plan: CloudPlan | null;
  plansPage: string;
  accountPage: string;
  problem: CloudProblem | null;
}

/** Another model answered than the one that was asked. */
export interface CloudStandIn {
  session: string;
  asked: string;
  answered: string;
  why: 'busy' | 'pictures';
}

export type ClaudeProblem = 'not-installed' | 'not-signed-in' | 'too-late' | 'no-part';

/** The Claude Code of the user on this computer. */
export interface ClaudeState {
  step: 'absent' | 'out' | 'in';
  doing: 'looking' | 'installing' | 'signing-in' | null;
  email: string;
  /** Such as "pro" or "max". Empty when they use a key. */
  plan: string;
  /** Anthropic's sign-in page, for when the browser did not open it. */
  page: string;
  problem: ClaudeProblem | null;
}

/** Plans that work through a program of their maker that the app gets by itself. */
export type PlanKind = 'gemini' | 'grok';

export type PlanProblem =
  'not-here' | 'not-downloaded' | 'wrong-program' | 'not-signed-in' | 'too-late';

export interface PlanState {
  step: 'absent' | 'out' | 'in';
  doing: 'getting' | 'signing-in' | null;
  /** How much of the program is downloaded, in percent. */
  done: number;
  /** The sign-in page, for when the browser did not open it. */
  page: string;
  problem: PlanProblem | null;
}

export type PlanStates = Record<PlanKind, PlanState>;

/** How much of a limit of a plan is used, in percent. */
export interface PlanLimit {
  name: string;
  used: number;
  resetsAt?: string;
}

/** What the agents took of the ChatGPT plan in the last five hours. */
export interface ChatGptUseState {
  steps: number;
  /** How many of them this chat took. */
  here: number;
  /** Only when OpenAI told. */
  limits: PlanLimit[];
}

/** In tokens. The cache is text that the model had seen before. */
export interface Tokens {
  input: number;
  output: number;
  cache: number;
}

/** What one chat used and made, with the helpers it called in. */
export interface ChatUsage {
  id: string;
  tokens: Tokens;
  /** The schedule that started it. */
  schedule: string | null;
  /** In lines, of what the agents wrote themselves. */
  code: { added: number; removed: number };
  files: string[];
}

export interface UsageReport {
  /** The first step that was counted. */
  since: number | null;
  chats: ChatUsage[];
}

/** What Claude Code last said about a chat and about the plan. */
export interface ClaudeGauge {
  /** How much of what the model can keep in mind is taken, in tokens. */
  room: { used: number; size: number } | null;
  limits: PlanLimit[];
}

/** Something a service looks up on the web by itself while it answers. */
export interface WebSearch {
  session: string;
  id: string;
  words: string;
  page: string;
  done: boolean;
}

export interface ChromeState {
  /** The user connected it. The extension may still be missing. */
  on: boolean;
  /** The browsers where agents can work right now. */
  browsers: { name: string; version: string; paused: boolean }[];
  /** Where agents may work without asking again. */
  sites: string[];
  askFirst: boolean;
  /** False means that the extension has to be loaded from `folder`. */
  inStore: boolean;
  folder: string;
}

/** The parts of the app outside of it: the "brandy" command, and the extension for VS Code. */
export type AppPart = 'terminal' | 'vscode';
export interface AppPartState {
  /** "old" is one of another version. The app renews it at its next start. */
  step: 'missing' | 'installed' | 'old';
  /** One sentence for the user. May be empty. */
  note: string;
  /** Whether it can be installed or removed here. */
  can: boolean;
}
export type AppPartsState = Record<AppPart, AppPartState>;

/** Something that the terminal or VS Code asks for. The window does it, because the chats live there. */
export interface OutsideWork {
  id: number;
  client: number;
  action: string;
  args: Record<string, unknown>;
}

export interface BrandyApi {
  apps: {
    state: () => Promise<AppPartsState>;
    /** Each gives the new state, or fails with a sentence for the user. */
    install: (part: AppPart) => Promise<AppPartsState>;
    remove: (part: AppPart) => Promise<AppPartsState>;
    onChange: (listener: (state: AppPartsState) => void) => () => void;
  };
  outside: {
    ready: () => Promise<void>;
    onWork: (listener: (work: OutsideWork) => void) => () => void;
    /** The terminal or VS Code window with this number was closed. */
    onLeft: (listener: (client: number) => void) => () => void;
    answer: (id: number, answer: { result?: unknown; error?: string }) => Promise<void>;
    tell: (client: number, message: { event: string }) => Promise<void>;
  };
  setTitleBar: (colors: { color: string; symbolColor: string }) => Promise<void>;
  chooseFolder: (title: string, start?: string) => Promise<string | null>;
  defaultFolder: () => Promise<string>;
  /** Where chats work that belong to no brand. */
  generalFolder: () => Promise<string>;
  capture: {
    /** Null when the Mac does not allow it yet. */
    places: () => Promise<CapturePlace[] | null>;
    /** A picture as a data address. Null when that window is gone. */
    take: (id: string) => Promise<string | null>;
    /** Opens the place in the Mac's settings where it is allowed. */
    allow: () => Promise<void>;
  };
  agents: {
    builtIn: () => Promise<BuiltIn[]>;
    /** Puts back the agents as they came with the app. */
    restore: (names: string[]) => Promise<void>;
  };
  skills: {
    builtIn: () => Promise<BuiltIn[]>;
    restore: (names: string[]) => Promise<void>;
    /** The skills of other AI tools here, and if agents may pick them by themselves. */
    others: () => Promise<Record<string, boolean>>;
    want: (name: string, on: boolean) => Promise<void>;
    /** Asks for skill files. Gives none when cancelled. */
    choose: () => Promise<string[]>;
    /** Reads .md, .zip and .skill files and folders without adding anything. */
    inspect: (paths: string[]) => Promise<FoundSkill[]>;
    add: (picks: { id: string; description: string }[]) => Promise<string[]>;
    reveal: (path: string) => Promise<void>;
  };
  memory: {
    state: () => Promise<MemoryState>;
    turn: (on: boolean) => Promise<void>;
    save: (memory: Omit<Memory, 'id'> & { id?: string }) => Promise<void>;
    remove: (ids: string[]) => Promise<void>;
    onChange: (listener: (state: MemoryState) => void) => () => void;
  };
  models: {
    state: () => Promise<ModelStorage>;
    /** Null when the drive of that folder is not there. */
    look: (dir: string) => Promise<Drive | null>;
    use: (dir: string) => Promise<{ restart: boolean }>;
    move: (dir: string, repos: string[]) => Promise<{ restart: boolean; leftBehind: string[] }>;
    cancelMove: () => Promise<void>;
    list: () => Promise<LocalModel[]>;
    remove: (id: string) => Promise<void>;
    /** Takes a model out of memory. */
    sleep: (id: string) => Promise<void>;
    /** The next answer uses the graphics card again, after it had failed. */
    tryCard: (id: string) => Promise<void>;
    settings: (id: string) => Promise<LocalModelSettings>;
    saveSettings: (id: string, settings: LocalModelSettings) => Promise<void>;
    computer: () => Promise<Computer>;
    onLive: (listener: (live: LocalLive | null) => void) => () => void;
    /** Starts a download from Hugging Face, or goes on where it stopped. */
    fetch: (repo: string, file: string) => Promise<void>;
    fetchState: (repo: string, file: string) => Promise<FetchState | null>;
    stopFetch: (repo: string, file: string) => Promise<void>;
    clearUnfinished: () => Promise<number>;
    shareCopies: () => Promise<number>;
    onMoveProgress: (listener: (progress: MoveProgress) => void) => () => void;
  };
  rules: {
    /** Rewrites what agents read after the brand, instructions or guardrails changed. */
    apply: () => Promise<void>;
    /** Whether the check before every action runs on this computer. */
    enforced: () => Promise<boolean>;
    asks: () => Promise<Ask[]>;
    answer: (id: string, allow: boolean) => Promise<void>;
    /** For a chat that the user stopped. */
    drop: (sessionId: string) => Promise<void>;
    log: () => Promise<GuardLogEntry[]>;
    onAsks: (listener: (asks: Ask[]) => void) => () => void;
  };
  files: {
    list: () => Promise<Library>;
    /** Asks for one to look at, which can be anywhere. Null when cancelled. */
    choose: () => Promise<string | null>;
    read: (path: string) => Promise<FileContent>;
    open: (path: string) => Promise<void>;
    reveal: (path: string) => Promise<void>;
    trash: (path: string) => Promise<void>;
    /** Asks for files when none are named, and copies them into the folder. */
    add: (folder: string, paths?: string[]) => Promise<string[]>;
    /** Agents may use these without asking, wherever they are. */
    give: (paths: string[]) => Promise<void>;
    newFolder: (parent: string, name: string) => Promise<string>;
    /** On the drive of the brand's folder. */
    room: () => Promise<Room>;
    /** Asks where to save, as PDF or as text. Gives the path, or null when cancelled. */
    save: (document: ResultDocument & { html: string }) => Promise<string | null>;
    /**
     * Puts the results of a workflow in the folder of the brand it was made for, or else of the
     * current one, and gives their folder.
     */
    saveResults: (folder: string, documents: ResultDocument[], brandId?: string) => Promise<string>;
  };
  projects: {
    chooseFiles: () => Promise<string[]>;
    /** Makes its folder inside the brand's. Files are copied in, folders are only linked. */
    make: (
      brandId: string,
      name: string,
      paths: string[]
    ) => Promise<Pick<Project, 'dir' | 'folders'>>;
  };
  artifacts: {
    /** Newest first. */
    list: () => Promise<Artifact[]>;
    forgetChat: (session: string) => Promise<void>;
    onChange: (listener: (artifacts: Artifact[]) => void) => () => void;
  };
  team: {
    onRequest: (listener: (request: TeamRequest) => void) => () => void;
    answer: (id: string, reply: TeamReply) => Promise<void>;
  };
  plugins: {
    inspect: (
      source: string,
      only?: string
    ) => Promise<{ stage: string; plugins: PluginPreview[] }>;
    install: (stage: string, ids: string[]) => Promise<PluginServer[]>;
    list: () => Promise<InstalledPlugin[]>;
    remove: (name: string) => Promise<void>;
    /** Which of these files and folders are plugins. The others can only be skills. */
    choose: () => Promise<string[]>;
    sort: (paths: string[]) => Promise<{ plugins: string[]; skills: string[] }>;
    files: (name: string) => Promise<PluginFile[]>;
    save: (plugin: OwnPlugin, before?: string) => Promise<InstalledPlugin>;
    markets: () => Promise<Market[]>;
    addMarket: (source: string) => Promise<Market>;
    removeMarket: (source: string) => Promise<void>;
  };
  backup: {
    save: () => Promise<string | null>;
    restore: () => Promise<{ restored: number; automations: unknown[] } | null>;
  };
  data: {
    state: () => Promise<KeptData>;
    /** Closes the app and deletes. It opens again unless the app is uninstalled too. */
    remove: (kinds: DataKind[], uninstall: boolean) => Promise<void>;
    /** What the last restart deleted. Told once. */
    removed: () => Promise<Erased | null>;
  };
  updates: {
    state: () => Promise<UpdateState>;
    onChange: (listener: (state: UpdateState) => void) => () => void;
    look: () => Promise<void>;
    fetch: () => Promise<void>;
    stop: () => Promise<void>;
    /** Closes the app, puts the new version in its place and opens it. */
    install: () => Promise<void>;
    seen: () => Promise<void>;
    /** Shows the file of an update that did not install itself. */
    reveal: () => Promise<void>;
    change: (settings: { from?: string; automatic?: boolean }) => Promise<void>;
  };
  signIns: {
    /** The names of the tools that need the user to sign in again. */
    ended: () => Promise<string[]>;
    onEnded: (listener: (names: string[]) => void) => () => void;
    /** A sign-in was put back, and the engine has to read its keys again. */
    onPutBack: (listener: () => void) => () => void;
  };
  logins: {
    canSave: () => Promise<boolean>;
    list: () => Promise<SavedLogin[]>;
    save: (login: NewLogin) => Promise<SavedLogin[]>;
    remove: (id: string) => Promise<SavedLogin[]>;
    letAgents: (id: string, may: boolean) => Promise<SavedLogin[]>;
    /** False when the user did not confirm it. It leaves the clipboard again by itself. */
    copyPassword: (id: string) => Promise<boolean>;
  };
  browser: {
    state: () => Promise<BrowserState>;
    onChange: (listener: (state: BrowserState) => void) => () => void;
    onWish: (listener: (wish: BrowserWish) => void) => () => void;
    /** A new tab at the front. Gives its number. */
    open: (address?: string) => Promise<number>;
    /** Goes to an address, or searches for what is not one. */
    go: (id: number, typed: string) => Promise<void>;
    move: (id: number, move: BrowserMove) => Promise<void>;
    share: (id: number, shared: boolean) => Promise<void>;
    /** Where the panel has room for the page, or null while something lies on top of it. */
    place: (box: Box | null) => Promise<void>;
    picture: (id: number) => Promise<string>;
    /** Signs out of every site and forgets what they kept. */
    clear: () => Promise<void>;
    /** The saved logins for the site in this tab. */
    logins: (id: number) => Promise<SavedLogin[]>;
    fillIn: (id: number, login: string) => Promise<LoginFill>;
  };
  terminals: {
    list: () => Promise<Terminal[]>;
    onChange: (listener: (terminals: Terminal[]) => void) => () => void;
    open: (placeId: string) => Promise<Terminal>;
    /** Everything it printed that is still known. From then on `onPart` tells the rest. */
    look: (id: string) => Promise<TerminalPart>;
    onPart: (listener: (part: TerminalPart) => void) => () => void;
    write: (id: string, data: string) => Promise<void>;
    resize: (id: string, cols: number, rows: number) => Promise<void>;
    /** Says how much of it is on screen. A program that prints a lot waits for that. */
    drew: (id: string, upTo: number) => Promise<void>;
    close: (id: string) => Promise<void>;
  };
  lock: {
    /** Known before anything is drawn, so nothing shows for a moment. */
    atStart: LockState;
    onChange: (listener: (state: LockState) => void) => () => void;
    /** Whether Windows Hello is set up. */
    isThere: () => Promise<boolean>;
    change: (settings: LockSettings) => Promise<LockState>;
    now: () => Promise<void>;
    unlock: () => Promise<LockState>;
    openWindowsSettings: () => Promise<void>;
  };
  account: {
    state: () => Promise<AccountState>;
    /** Also finds out whether people can have an account yet. */
    look: () => Promise<AccountState>;
    onChange: (listener: (state: AccountState) => void) => () => void;
    /** Opens our page in the browser. Answers when the user is done there. */
    connect: (need: AccountNeed) => Promise<AccountState>;
    /** The same page once more, while the app waits for the user there. */
    openAgain: () => Promise<void>;
    cancel: () => Promise<void>;
    refresh: () => Promise<AccountState>;
    setUpdates: (updates: boolean) => Promise<AccountState>;
    signOut: () => Promise<boolean>;
  };
  background: {
    get: () => Promise<BackgroundSettings>;
    set: (settings: BackgroundSettings) => Promise<void>;
    /** The user closed the last window and has to choose what that means. */
    onClosing: (listener: () => void) => () => void;
    /** Says that this page can show that question. */
    listen: () => Promise<void>;
    close: (choice: 'keep' | 'quit', remember: boolean) => Promise<void>;
  };
  /** Opens the page of Windows that does this for the copy from the Microsoft Store. */
  windowsPage: (page: 'updates' | 'startup') => Promise<void>;
  /** Whether one program answers our own tools for all chats. */
  sharedToolsRun: () => Promise<boolean>;
  /** The working memory of the computer. */
  ram: {
    use: () => Promise<RamUse>;
    saves: () => Promise<boolean>;
    setSaves: (save: boolean) => Promise<void>;
    /** Whether chats should close as soon as they have nothing to do. */
    isTight: () => Promise<boolean>;
    /** Takes the model on this computer out of memory, unless it is answering. */
    restModel: () => Promise<void>;
    /** A model needs the memory that quiet chats still hold. */
    onMakeRoom: (listener: () => void) => () => void;
  };
  openOwnFolder: (folder: 'settings' | 'logs' | 'licenses') => Promise<string>;
  openPrivacyNote: () => Promise<string>;
  /** From the account of the computer. Empty when it does not hold one. */
  firstName: () => Promise<string>;
  /** The readable words of a website, to fill in a brand. */
  readSite: (address: string) => Promise<SiteText>;
  look: {
    get: (brandId: string) => Promise<ShownLook>;
    set: (brandId: string, patch: Partial<Look>) => Promise<ShownLook>;
    fromSite: (brandId: string, address: string) => Promise<ShownLook>;
    /** Null when the user picked nothing. */
    chooseLogo: (brandId: string) => Promise<ShownLook | null>;
  };
  /** What an AI service said against a key, for services that don't check it when asked for models. */
  keyRefusal: (service: string, key: string) => Promise<string | null>;
  serviceFacts: () => Promise<Record<string, ServiceFacts>>;
  usage: () => Promise<UsageReport>;
  chatgpt: {
    state: () => Promise<ChatGptState>;
    onChange: (listener: (state: ChatGptState) => void) => () => void;
    /** Opens OpenAI's page in the browser. Answers when the user is done there. */
    connect: (another?: boolean) => Promise<ChatGptState>;
    cancel: () => Promise<void>;
    /** False when OpenAI could not be told. */
    signOut: () => Promise<boolean>;
    use: (sessionId: string) => Promise<ChatGptUseState>;
  };
  cloud: {
    state: () => Promise<CloudState>;
    onChange: (listener: (state: CloudState) => void) => () => void;
    onStandIn: (listener: (standIn: CloudStandIn) => void) => () => void;
    /** Shows a code and opens the page where the user confirms it. Answers when that is done. */
    connect: () => Promise<CloudState>;
    cancel: () => Promise<void>;
    /** Asks again for the plan, what is used of it and the models. */
    refresh: () => Promise<CloudState>;
    /** False when Brandy Cloud could not be told. */
    signOut: () => Promise<boolean>;
  };
  claude: {
    state: () => Promise<ClaudeState>;
    /** Checks again what is on this computer. */
    look: () => Promise<ClaudeState>;
    onChange: (listener: (state: ClaudeState) => void) => () => void;
    /** Installs Claude Code where it is missing and opens Anthropic's sign-in. */
    connect: () => Promise<ClaudeState>;
    cancel: () => Promise<void>;
    gauge: (sessionId: string) => Promise<ClaudeGauge>;
    /** What each model is called, such as "Opus 5.6" for "opus". */
    names: () => Promise<Record<string, string>>;
  };
  plans: {
    states: () => Promise<PlanStates>;
    onChange: (listener: (states: PlanStates) => void) => () => void;
    /** Gets the program where it is missing and opens its own sign-in. */
    connect: (kind: PlanKind) => Promise<PlanState>;
    cancel: (kind: PlanKind) => Promise<void>;
    signOut: (kind: PlanKind) => Promise<void>;
  };
  chrome: {
    state: () => Promise<ChromeState>;
    onChange: (listener: (state: ChromeState) => void) => () => void;
    connect: () => Promise<void>;
    disconnect: () => Promise<void>;
    /** Opens the page or the folder where the extension is. */
    getExtension: () => Promise<void>;
    askFirst: (on: boolean) => Promise<void>;
    forgetSite: (site: string) => Promise<void>;
  };
  onWebSearch: (listener: (search: WebSearch) => void) => () => void;
  searchRegistry: (query: string) => Promise<RegistryEntry[]>;
  /** Introduces this app to a service that signs users in only for apps it knows. */
  registerApp: (serverUrl: string) => Promise<{ id: string; secret?: string }>;
  notify: (note: { kind: NoticeKind; title: string; body: string; route: string }) => Promise<void>;
  onOpenRoute: (listener: (route: string) => void) => () => void;
}
