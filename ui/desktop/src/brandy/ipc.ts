import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  net,
  powerMonitor,
  powerSaveBlocker,
  safeStorage,
  shell,
  type IpcMainInvokeEvent,
  type Session,
} from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AccountNeed,
  AppPart,
  Ask,
  AskKind,
  BackgroundSettings,
  BrandStore,
  BrandyApi,
  ProjectStore,
  DataKind,
  KeptData,
  LocalModelSettings,
  LockSettings,
  Look,
  Memory,
  Box,
  BrowserMove,
  NewLogin,
  OwnPlugin,
  PlanKind,
  ResultDocument,
  TeamReply,
} from './api';
import { ACCOUNT_PLACE, BrandyAccount } from './account';
import { Artifacts } from './artifacts';
import { Asks } from './asks';
import { ChatGptAccount } from './chatgptAccount';
import { ChatGptPlan } from './chatgptPlan';
import { ChatGptUse } from './chatgptUse';
import { ClaudeCode } from './claudeCode';
import { readClaudeGauge, readClaudeNames } from './claudeGauge';
import { PlanPrograms } from './planPrograms';
import { NO_BRAND } from './projects';
import { Usage } from './usage';
import { CloudRelay } from './cloud';
import { CloudAccount } from './cloudAccount';
import { ChromeLink, STORE_URL } from './chromeLink';
import { ConnectedTools } from './connected';
import { Background, setOpenAtLogin } from './background';
import { Ram } from './ram';
import { SharedTools } from './sharedTools';
import { Terminals } from './terminals';
import { makeBackup, restoreBackup } from './backup';
import { capture, capturePlaces } from './capture';
import {
  binDir,
  chromeExtensionDir,
  commandDir,
  configDir,
  dataRoot,
  defaultWorkingDir,
  legalDir,
  localModels,
  modelStorage,
  places,
  seedDir,
  vscodeExtensionDir,
} from './bootstrap';
import { measureData, measureFolder, takeResult, writePlan } from './erase';
import { documentPage, fileName, printPdf, saveResults } from './documents';
import {
  addFiles,
  assertInFolders,
  brandFolders,
  listFiles,
  makeFolder,
  makeProjectFolder,
  opensSafely,
  readFile,
  rememberGiven,
  roomFor,
} from './files';
import { serveFiles } from './fileServer';
import { servePages } from './pageServer';
import { windowsHello, type Hello } from './hello';
import { LocalEngine } from './localEngine';
import { describeComputer, findPrograms, lookAgain, type Programs } from './localPrograms';
import { refuse, serve } from './localServer';
import { AppLock } from './lock';
import { Browser } from './browser/browser';
import { AgentsDoor } from './browser/door';
import { Logins } from './logins';
import { introduceEngine, tellEngine } from './localService';
import { Memories } from './memory';
import { fromStore, lastingToolsProgram, WINDOWS_PAGES } from './microsoftStore';
import { ModelFetcher } from './modelFetch';
import { clearNoticesOnReturn, notice, withdraw } from './notices';
import { Markets } from './markets';
import { Plugins } from './plugins';
import { searchRegistry } from './registry';
import { firstNameFrom } from './person';
import { registerApp } from './registerApp';
import { Requests } from './requests';
import { applyRules, followLooks, installGuard, removeBrandNotes } from './rules';
import { readSite } from './site';
import { builtIn, restore } from './seed';
import { sealFile, unsealFile, sealWith } from './sealed';
import { keyRefusal } from './serviceKeys';
import { SignIns } from './signIns';
import { SkillFiles } from './skillFiles';
import { createSource, type NewSource } from './sources';
import { readStore, writeStore } from './store';
import { startStudio } from './studio';
import { getLook, LOGO_ENDINGS, lookFromSite, setLook, takeLogo } from './studio/look';
import { setTitleBar } from './titleBar';
import { howToUninstall } from './uninstall';
import { prepareInstall, updateKind } from './installUpdate';
import { EditorPart, notInStore, TerminalPart } from './outside/parts';
import { Outside } from './outside/outside';
import { OnlineServices } from './onlineServices';
import { OtherSkills } from './otherSkills';
import { Updates } from './updates';
import { getLoginShellPath } from '../loginShellPath';
import { pathVariable } from '../utils/pathUtils';
import type { NoticeKind } from '../utils/settings';

const MAX_WORKFLOW_BYTES = 1024 * 1024;

const ASK_TITLES: Record<AskKind, string> = {
  send: 'An agent wants to send a message',
  publish: 'An agent wants to publish or change something',
  spend: 'An agent wants to spend money',
  delete: 'An agent wants to delete something',
  system: 'An agent wants to change something on this computer',
  outside: 'An agent wants to use a file outside its folder',
  command: 'An agent wants to run a command',
  site: 'An agent wants to work on a new site',
  login: 'An agent wants to sign in with a saved login',
};

sealWith(safeStorage);

let wasSeen = false;
app.on('browser-window-focus', () => (wasSeen = true));

const openPage = (url: string) =>
  void shell
    .openExternal(url)
    .catch((error) => console.error('[Brandy] No browser opened:', error));
const secretsFile = path.join(configDir, 'secrets.yaml');
const sealedSecrets = path.join(configDir, 'secrets.sealed');

/** What Windows needs to open sealed files again is written down some time after the start. */
function canBeOpenedAgain(): boolean {
  if (process.platform !== 'win32') return true;
  try {
    const state = fs.readFileSync(path.join(app.getPath('userData'), 'Local State'), 'utf8');
    return state.includes('"encrypted_key"');
  } catch {
    return false;
  }
}

function sealKeys(): void {
  signIns.stop();
  try {
    if (canBeOpenedAgain()) sealFile(secretsFile, sealedSecrets);
  } catch (error) {
    console.error('[Brandy] Could not seal the keys:', error);
  }
}

const asks = new Asks(configDir);
const requests = new Requests(configDir);
const artifacts = new Artifacts(configDir);
const memories = new Memories(configDir);
const fetcher = new ModelFetcher(
  () => modelStorage.currentDir(),
  (url, init) => net.fetch(url, init)
);

const updates = new Updates(
  {
    version: app.getVersion(),
    kind: updateKind(),
    folder: path.join(dataRoot, 'updates'),
    file: path.join(configDir, 'brandy', 'updates.json'),
  },
  (url, init) => net.fetch(url, init),
  (state) => toAllWindows('brandy-updates-changed', state)
);

let looking: Promise<Programs> | undefined;
const programs = () => (looking ??= findPrograms(binDir));
const otherSkills = new OtherSkills(
  app.getPath('home'),
  [path.join(configDir, 'skills'), path.join(dataRoot, '.agents', 'plugins')],
  configDir
);
const ram = new Ram(configDir);
const localEngine = new LocalEngine(
  localModels,
  async () => lookAgain(await programs()),
  path.join(app.getPath('userData'), 'logs', 'local-model.log'),
  otherSkills,
  {
    total: os.totalmem(),
    free: () => ram.free(),
    inReach: () => ram.inReach(),
    restsAfter: () => ram.modelRestsAfter(),
    makeRoom: () => toAllWindows('brandy-ram-make-room', null),
  },
  (live) => toAllWindows('brandy-models-live', live)
);
app.on('will-quit', () => localEngine.stop());

const fetchUrl = (url: string, init?: globalThis.RequestInit) => net.fetch(url, init);
const online = new OnlineServices(configDir, otherSkills, fetchUrl);
const chatgpt = new ChatGptAccount(configDir, fetchUrl, openPage, (state) =>
  toAllWindows('brandy-chatgpt-changed', state)
);
const chatgptUse = new ChatGptUse(configDir);
const usage = new Usage(dataRoot);
const chatgptPlan = new ChatGptPlan(chatgpt, otherSkills, fetchUrl, chatgptUse, (search) =>
  toAllWindows('brandy-web-search', search)
);

const cloud = new CloudAccount(
  {
    base: process.env.BRANDY_CLOUD_URL ?? 'https://cloud.hibrandy.com',
    version: app.getVersion(),
    configDir,
    computer: os.hostname(),
  },
  fetchUrl,
  openPage,
  (state) => toAllWindows('brandy-cloud-changed', state)
);
const cloudRelay = new CloudRelay(cloud, otherSkills, (standIn) =>
  toAllWindows('brandy-cloud-stand-in', standIn)
);

const toolsProgram = path.join(
  binDir,
  process.platform === 'win32' ? 'brandy-tools.exe' : 'brandy-tools'
);
const programEnv = async () => {
  const own = await getLoginShellPath();
  const env = { ...process.env, BRANDY_CONFIG_DIR: configDir };
  return own ? { ...env, [pathVariable()]: own } : env;
};
const planPrograms = new PlanPrograms(
  configDir,
  programEnv,
  (url, init) => net.fetch(url as string, init),
  (states) => toAllWindows('brandy-plans-changed', states)
);
const CLAUDE_UPDATES = 24 * 60 * 60_000;
const claude = new ClaudeCode(
  configDir,
  app.getPath('home'),
  programEnv,
  (state) => toAllWindows('brandy-claude-changed', state),
  { file: toolsProgram, args: ['claude', path.join(binDir, 'claude', 'claude-agent.js'), 'get'] }
);
const sharedTools = new SharedTools(toolsProgram, configDir, (line) => console.warn(line));
const terminals = new Terminals(
  { file: toolsProgram, args: [] },
  programEnv,
  (part) => toAllWindows('brandy-terminal-part', part),
  (list) => toAllWindows('brandy-terminals-changed', list)
);
app.on('will-quit', () => {
  terminals.stop();
  outside.close();
  browserDoor.close();
  sharedTools.stop();
  sealKeys();
});
const signIns = new SignIns(
  configDir,
  fetchUrl,
  (ended) => toAllWindows('brandy-sign-ins-changed', ended),
  () => toAllWindows('brandy-sign-ins-put-back', null)
);
const connectedTools = new ConnectedTools(signIns, fetchUrl);
const logins = new Logins(configDir, clipboard);
const browser = new Browser(
  (state) => toAllWindows('brandy-browser-changed', state),
  (window, wish) => window.webContents.send('brandy-browser-wish', wish)
);
const browserDoor = new AgentsDoor(browser, logins, (sessionId, site, login) =>
  asks.ask({ sessionId, source: 'chrome', tool: 'sign_in', kind: 'login', input: { site, login } })
);
/** For trying the lock out on a computer without Windows Hello. */
const playedHello = !app.isPackaged && process.env.BRANDY_FAKE_HELLO;
const hello: Hello = playedHello
  ? { isThere: async () => true, ask: async () => (playedHello === 'yes' ? 'yes' : 'no') }
  : windowsHello;
const lock = new AppLock(
  configDir,
  hello,
  () => powerMonitor.getSystemIdleTime(),
  (state) => {
    if (state.locked) browser.hide();
    toAllWindows('brandy-lock-changed', state);
    outside.lockChanged(state.locked);
  }
);
const account = new BrandyAccount(
  (!app.isPackaged && process.env.BRANDY_ACCOUNT_PLACE) || ACCOUNT_PLACE,
  app.getVersion(),
  configDir,
  fetchUrl,
  openPage,
  (state) => toAllWindows('brandy-account-changed', state)
);
const chrome = new ChromeLink({
  configDir,
  dataRoot,
  home: os.homedir(),
  program: fromStore ? lastingToolsProgram() : toolsProgram,
  extension: chromeExtensionDir,
});

const outside = new Outside({
  configDir,
  exe: process.execPath,
  version: app.getVersion(),
  isLocked: () => lock.state().locked,
  parts: fromStore
    ? { terminal: notInStore, vscode: notInStore }
    : { terminal: new TerminalPart(commandDir), vscode: new EditorPart(vscodeExtensionDir) },
  onChange: (state) => toAllWindows('brandy-apps-changed', state),
  show: (chat) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return;
    show(window);
    window.webContents.send(
      'brandy-open-route',
      `/pair?resumeSessionId=${encodeURIComponent(chat)}`
    );
  },
  log: (line) => console.warn(`[Brandy] ${line}`),
});

/** A computer that goes to sleep stops the download, and large ones take hours. */
function keepAwake() {
  const blocker = powerSaveBlocker.start('prevent-app-suspension');
  const timer = setInterval(() => {
    if (fetcher.busy()) return;
    clearInterval(timer);
    powerSaveBlocker.stop(blocker);
  }, 5000);
}
export const background = new Background(configDir);
let enforced = false;

/** Must finish before the engine starts, because the engine reads all of this once. */
export async function prepareBrandy(log: (message: string) => void): Promise<void> {
  asks.reset();
  requests.reset();
  try {
    unsealFile(secretsFile, sealedSecrets);
  } catch (error) {
    log(`Could not open the keys: ${error}`);
  }
  signIns.start();
  void chrome.start().catch((error) => log(`Could not get ready to work in Chrome: ${error}`));
  const tools = sharedTools
    .start()
    .then(tellEngine, (error) => log(`Each chat starts its own tool programs: ${error}`));
  try {
    applyRules(configDir);
    followLooks(configDir, log);
  } catch (error) {
    log(`Could not write the instructions: ${error}`);
  }
  try {
    enforced = await installGuard(dataRoot, binDir, log);
  } catch (error) {
    log(`Could not put the guardrails in place: ${error}`);
  }
  try {
    const { files } = await programs();
    introduceEngine(configDir, files.length > 0 ? await localEngine.start() : null);
  } catch (error) {
    log(`Could not get ready to run models on this computer: ${error}`);
  }
  tellEngine({
    // Holds only the way to Claude Code, so that it changes nothing for other programs.
    GOOSE_SEARCH_PATHS: JSON.stringify([path.join(binDir, 'claude')]),
    BRANDY_CLAUDE_FILE: claude.programFile,
    // The "brandy" command is for the user. In here it would let an agent say yes to itself.
    BRANDY_AGENT: '1',
  });
  void claude.look().then(() => claude.refresh());
  setInterval(() => void claude.refresh(), CLAUDE_UPDATES).unref();
  void cloud.refresh();
  try {
    const { port } = await serve(async (req, res) => {
      const service = [chatgptPlan, cloudRelay, connectedTools, online].find(({ handles }) =>
        handles(req.url!)
      );
      if (service) await service.answer(req, res);
      else refuse(res, 404, 'Not found');
    });
    tellEngine({
      ...chatgptPlan.introduce(configDir, port),
      ...cloudRelay.introduce(configDir, port),
      ...connectedTools.env(port),
      ...online.env(port),
    });
  } catch (error) {
    log(`Could not get ready to pass on requests: ${error}`);
  }
  await tools;
}

/** What Windows calls this window. */
const handleOf = (window: BrowserWindow) => {
  const bytes = window.getNativeWindowHandle();
  return bytes.length === 8 ? bytes.readBigUInt64LE() : BigInt(bytes.readUInt32LE());
};

/** From the pixels of the page to those of the window. */
function scaled(box: Box, window: BrowserWindow): Box {
  const zoom = window.webContents.getZoomFactor();
  const at = (pixels: number) => Math.round(pixels * zoom);
  return { x: at(box.x), y: at(box.y), width: at(box.width), height: at(box.height) };
}

function show(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function toAllWindows(channel: string, value: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, value);
  }
}

function announce(ask: Ask, silent: boolean): void {
  if (BrowserWindow.getFocusedWindow()) return;
  const note = {
    silent,
    title: ASK_TITLES[ask.kind] ?? 'An agent needs your OK',
    body: 'Open Brandy Agents to allow it or stop it.',
  };
  notice('questions', note, () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) show(window);
  });
}

const brandStore = () => readStore(configDir, 'brands') as BrandStore | null;
const projectStore = () =>
  (readStore(configDir, 'projects') as ProjectStore | null) ?? { open: '', projects: [] };
/** For chats that belong to no brand, so that they do not read what is written down for one. */
const generalFolder = () => path.join(defaultWorkingDir, 'General chats');
const folders = () => [
  ...brandFolders(brandStore(), defaultWorkingDir, projectStore().projects),
  { id: NO_BRAND, dir: generalFolder() },
];
/** For pictures and videos: also the small pictures of what agents made. */
export function serveBrandFiles(session: Session): void {
  serveFiles(session, (file) =>
    chosen.has(file) ? file : assertInFolders(file, [...folders(), { dir: artifacts.previews }])
  );
  servePages(session, (file) => assertShown(path.normalize(file)));
}
/** Files from elsewhere that the user picked to look at, until the app closes. */
const chosen = new Set<string>();
const assertShown = (file: string) => (chosen.has(file) ? file : assertInFolders(file, folders()));
/** A folder to put something in: one of the brands' own, or one inside it. */
const assertFolder = (folder: string) => {
  const known = folders().some(({ dir }) => path.resolve(dir) === path.resolve(folder));
  return known ? path.resolve(folder) : assertInFolders(folder, folders());
};
/** Of a brand or a project. Without an id, of the one on screen. */
const folderOf = (id = projectStore().open || brandStore()?.current) =>
  folders().find((folder) => folder.id === id)?.dir ?? folders()[0].dir;

/** Without a folder of its own the app works in the home folder, which it must never delete. */
const ownFilesFolder = () => defaultWorkingDir !== os.homedir();

async function keptData(): Promise<KeptData> {
  const sizes = measureData(places);
  const models = localModels.all();
  const files = ownFilesFolder() ? measureFolder(defaultWorkingDir) : { size: 0, count: 0 };
  const brands = brandStore()?.brands ?? [];
  const inside = (parent: string, dir: string) => !path.relative(parent, dir).startsWith('..');
  const { dir, missing } = await modelStorage.state();
  const elsewhere = inside(dataRoot, dir) ? [] : models;
  return {
    sizes: {
      memory: 0,
      brands: 0,
      jobs: 0,
      made: 0,
      keys: 0,
      settings: 0,
      ...sizes,
      models: elsewhere.reduce((sum, model) => sum + model.size, sizes.models ?? 0),
      files: files.size,
    },
    memories: memories.state().items.length,
    brands: brands.map(({ name }) => name),
    models: models.map(({ repo }) => repo.split('/')[1]),
    files: files.count,
    places: { data: dataRoot, models: dir, files: defaultWorkingDir },
    modelsShared: modelStorage.isShared(),
    modelsAway: missing,
    ownFolders: brands
      .map((brand) => brand.dir)
      .filter((folder) => folder && !inside(defaultWorkingDir, folder)),
    uninstall: howToUninstall(),
  };
}

function documentAs(
  extension: string,
  { title, text, html }: ResultDocument & { html: string }
): Buffer | string | Promise<Buffer> {
  if (extension === '.md' || extension === '.txt') return text;
  return extension === '.html' ? documentPage(title, html) : printPdf(title, html);
}

export function registerBrandyIpc(
  requireWindow: (event: IpcMainInvokeEvent) => BrowserWindow,
  {
    ensureTray,
    mayNotify,
    noticeSound,
    stopEngine,
  }: {
    /** Whether there is an icon that opens the window again. */
    ensureTray: () => boolean;
    mayNotify: (kind: NoticeKind) => boolean;
    noticeSound: () => boolean;
    stopEngine: () => Promise<void>;
  }
): void {
  const plugins = new Plugins(dataRoot, configDir, (url) => net.fetch(url));
  const markets = new Markets(configDir, (url) => net.fetch(url));
  const skillFiles = new SkillFiles(dataRoot, configDir);
  let moving: { cancelled: boolean } | null = null;
  /** The engines hold files that are about to be deleted or replaced. */
  const stopWork = async (window: BrowserWindow) => {
    window.webContents.session.flushStorageData();
    localEngine.stop();
    await stopEngine();
  };

  const handle = <A extends unknown[]>(
    channel: string,
    work: (window: BrowserWindow, ...args: A) => unknown
  ) => ipcMain.handle(channel, (event, ...args) => work(requireWindow(event), ...(args as A)));

  void outside.begin();
  outside.restWhenAlone(
    () => wasSeen || BrowserWindow.getAllWindows().some((window) => window.isVisible()),
    () => app.quit()
  );
  handle('brandy-apps-state', () => outside.state());
  handle('brandy-apps-install', (_w, part: AppPart) => outside.install(part));
  handle('brandy-apps-remove', (_w, part: AppPart) => outside.remove(part));
  handle('brandy-outside-ready', ({ webContents }) => {
    const { id } = webContents;
    outside.ready({ id, send: (channel, value) => webContents.send(channel, value) });
    const gone = () => outside.gone(id);
    webContents.once('destroyed', gone);
    webContents.once('render-process-gone', gone);
    webContents.once('did-navigate', gone);
  });
  handle('brandy-outside-answer', (_w, id: number, answer: { result?: unknown; error?: string }) =>
    outside.answer(id, answer)
  );
  handle('brandy-outside-tell', (_w, client: number, message: { event: string }) =>
    outside.tell(client, message)
  );

  handle('brandy-create-source', (_w, source: NewSource) => createSource(configDir, source));
  handle('brandy-store-read', (_w, name: string) => readStore(configDir, name));
  handle('brandy-store-write', (_w, name: string, value: unknown) => {
    writeStore(configDir, name, value);
    return true;
  });
  handle('brandy-export-workflow', async (window, name: string, content: string) => {
    const file = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Workflow'}.brandy-workflow.json`;
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'Save workflow',
      defaultPath: path.join(app.getPath('documents'), file),
      filters: [{ name: 'Brandy workflow', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    await fs.promises.writeFile(filePath, content, 'utf8');
    return filePath;
  });
  handle('brandy-import-workflow', async (window) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Open a workflow file',
      properties: ['openFile'],
      filters: [{ name: 'Brandy workflow', extensions: ['json'] }],
    });
    if (canceled || !filePaths[0]) return null;
    const { size } = await fs.promises.stat(filePaths[0]);
    if (size > MAX_WORKFLOW_BYTES) throw new Error('This file is too large to be a workflow.');
    return fs.promises.readFile(filePaths[0], 'utf8');
  });

  handle('brandy-title-bar', (window, colors: { color: string; symbolColor: string }) =>
    setTitleBar(window, colors)
  );
  handle('brandy-default-folder', () => defaultWorkingDir);
  handle('brandy-general-folder', () => {
    fs.mkdirSync(generalFolder(), { recursive: true });
    return generalFolder();
  });
  handle('brandy-choose-folder', async (window, title: string, start?: string) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title,
      defaultPath: start || defaultWorkingDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    return canceled ? null : (filePaths[0] ?? null);
  });

  handle('brandy-capture-places', () => capturePlaces());
  handle('brandy-capture-take', (window, id: string) => capture(id, window));
  handle('brandy-capture-allow', () =>
    shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
    )
  );

  handle('brandy-agents-built-in', () => builtIn(seedDir, configDir, 'agents'));
  handle('brandy-agents-restore', (_w, names: string[]) =>
    restore(seedDir, configDir, 'agents', names)
  );

  handle('brandy-skills-built-in', () => builtIn(seedDir, configDir, 'skills'));
  handle('brandy-skills-restore', (_w, names: string[]) =>
    restore(seedDir, configDir, 'skills', names)
  );
  handle('brandy-skills-others', () => otherSkills.list());
  handle('brandy-skills-want', (_w, name: string, on: boolean) => otherSkills.want(name, on));
  handle('brandy-skills-choose', async (window) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a skill',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Skills', extensions: ['md', 'markdown', 'txt', 'zip', 'skill'] }],
    });
    return filePaths;
  });
  handle('brandy-skills-inspect', (_w, paths: string[]) => skillFiles.inspect(paths));
  handle('brandy-skills-add', (_w, picks: { id: string; description: string }[]) =>
    skillFiles.add(picks)
  );
  handle('brandy-skills-reveal', (_w, file: string) =>
    shell.showItemInFolder(assertInFolders(file, [{ dir: path.join(configDir, 'skills') }]))
  );

  handle('brandy-memory-state', () => memories.state());
  handle('brandy-memory-turn', (_w, on: boolean) => {
    memories.turn(on);
    toAllWindows('brandy-memory-changed', memories.state());
  });
  handle('brandy-memory-save', (_w, memory: Omit<Memory, 'id'> & { id?: string }) => {
    memories.save(memory);
    toAllWindows('brandy-memory-changed', memories.state());
  });
  handle('brandy-memory-remove', (_w, ids: string[]) => {
    memories.remove(ids);
    toAllWindows('brandy-memory-changed', memories.state());
  });
  memories.watch((state) => toAllWindows('brandy-memory-changed', state));

  handle('brandy-models-state', () => modelStorage.state());
  handle('brandy-models-look', (_w, dir: string) => modelStorage.look(dir));
  handle('brandy-models-use', (_w, dir: string) => modelStorage.use(dir));
  handle('brandy-models-list', () =>
    localModels.list(localEngine.awake(), (id) => localEngine.isOffCard(id))
  );
  handle('brandy-models-remove', async (_w, id: string) => {
    await localEngine.sleep(id);
    localModels.remove(id);
  });
  handle('brandy-models-sleep', (_w, id: string) => localEngine.sleep(id));
  handle('brandy-models-try-card', (_w, id: string) => localEngine.tryCard(id));
  handle('brandy-models-settings', (_w, id: string) => localModels.settings(id));
  handle('brandy-models-save-settings', (_w, id: string, settings: LocalModelSettings) =>
    localModels.saveSettings(id, settings)
  );
  handle('brandy-models-computer', async () => describeComputer(await programs()));
  handle('brandy-models-fetch', (_w, repo: string, file: string) => {
    fetcher.start(repo, file);
    keepAwake();
  });
  handle('brandy-models-fetch-state', (_w, repo: string, file: string) =>
    fetcher.state(repo, file)
  );
  handle('brandy-models-fetch-stop', (_w, repo: string, file: string) => fetcher.stop(repo, file));
  handle('brandy-models-clear', () => (fetcher.busy() ? 0 : modelStorage.clearUnfinished()));
  handle('brandy-models-share', () => modelStorage.shareCopies());
  handle('brandy-models-move', async (window, dir: string, repos: string[]) => {
    if (moving) throw new Error('Models are already being moved.');
    const signal = { cancelled: false };
    moving = signal;
    let last = 0;
    try {
      return await modelStorage.move(
        dir,
        repos,
        (progress) => {
          if (Date.now() - last < 200 && progress.copied < progress.total) return;
          last = Date.now();
          if (!window.isDestroyed()) window.webContents.send('brandy-move-progress', progress);
        },
        signal
      );
    } finally {
      moving = null;
    }
  });
  handle('brandy-models-cancel', () => {
    if (moving) moving.cancelled = true;
  });

  handle('brandy-rules-apply', () => applyRules(configDir));
  handle('brandy-rules-enforced', () => enforced);
  handle('brandy-asks', () => asks.list());
  handle('brandy-ask-answer', (_w, id: string, allow: boolean) => {
    asks.answer(id, allow === true);
    toAllWindows('brandy-asks-changed', asks.list());
  });
  handle('brandy-asks-drop', (_w, sessionId: string) => {
    asks.drop(sessionId);
    toAllWindows('brandy-asks-changed', asks.list());
  });
  handle('brandy-guard-log', () => asks.log());
  startStudio(configDir);
  asks.watch((list, added) => {
    toAllWindows('brandy-asks-changed', list);
    if (list.length === 0) withdraw('questions');
    if (mayNotify('needs')) added.forEach((ask) => announce(ask, !noticeSound()));
  });
  clearNoticesOnReturn();

  handle('brandy-artifacts', () => artifacts.list());
  handle('brandy-artifacts-forget', (_w, session: string) => artifacts.forgetChat(session));
  artifacts.watch((list) => toAllWindows('brandy-artifacts-changed', list));
  handle('brandy-team-answer', (_w, id: string, reply: TeamReply) => requests.answer(id, reply));
  requests.watch((request) => toAllWindows('brandy-team-request', request));

  handle('brandy-files-list', () => listFiles(folders()));
  handle('brandy-files-choose', async (window) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Open a file',
      defaultPath: folderOf(),
      properties: ['openFile'],
    });
    if (filePaths.length === 0) return null;
    const file = fs.realpathSync(filePaths[0]);
    chosen.add(file);
    return file;
  });
  handle('brandy-files-read', (_w, file: string) => readFile(assertShown(file)));
  handle('brandy-files-open', async (_w, file: string) => {
    const real = assertShown(file);
    if (!opensSafely(real)) return shell.showItemInFolder(real);
    const problem = await shell.openPath(real);
    if (problem) shell.showItemInFolder(real);
  });
  handle('brandy-files-reveal', async (_w, file: string) => {
    const real = assertShown(file);
    if (fs.statSync(real).isDirectory()) await shell.openPath(real);
    else shell.showItemInFolder(real);
  });
  handle('brandy-files-trash', (_w, file: string) =>
    shell.trashItem(assertInFolders(file, folders()))
  );
  handle('brandy-files-add', async (window, folder: string, paths?: string[]) => {
    const to = assertFolder(folder);
    if (paths) return addFiles(to, paths);
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Add files',
      properties: ['openFile', 'multiSelections'],
    });
    return addFiles(to, filePaths);
  });
  handle('brandy-files-give', (_w, paths: string[]) => rememberGiven(configDir, paths));
  handle('brandy-files-new-folder', (_w, parent: string, name: string) =>
    makeFolder(assertFolder(parent), fileName(name))
  );
  handle('brandy-files-room', () => roomFor(folderOf()));
  handle('brandy-files-save', async (window, document: ResultDocument & { html: string }) => {
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'Save document',
      defaultPath: path.join(folderOf(), `${fileName(document.title)}.pdf`),
      filters: [
        { name: 'PDF', extensions: ['pdf'] },
        { name: 'Text with formatting (Markdown)', extensions: ['md'] },
        { name: 'Web page', extensions: ['html'] },
      ],
    });
    if (canceled || !filePath) return null;
    await fs.promises.writeFile(filePath, await documentAs(path.extname(filePath), document));
    return filePath;
  });
  handle(
    'brandy-files-results',
    (_w, folder: string, documents: ResultDocument[], brandId?: string) =>
      saveResults(folderOf(brandId), folder, documents)
  );

  handle('brandy-first-name', () => firstNameFrom(os.userInfo().username));

  handle('brandy-projects-choose', async (window) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Files for this project',
      properties: ['openFile', 'multiSelections'],
    });
    return filePaths;
  });
  handle('brandy-projects-make', (_w, brandId: string, name: string, paths: string[]) =>
    makeProjectFolder(folderOf(brandId), name, paths)
  );

  handle('brandy-plugins-inspect', (_w, source: string, only?: string) =>
    plugins.inspect(source, only)
  );
  handle('brandy-plugins-install', (_w, stage: string, ids: string[]) =>
    plugins.install(stage, ids)
  );
  handle('brandy-plugins-list', () => plugins.list());
  handle('brandy-plugins-remove', (_w, name: string) => plugins.remove(name));
  handle('brandy-plugins-choose', async (window) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a plugin or a skill',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Plugins and skills', extensions: ['zip', 'plugin', 'skill', 'md', 'markdown'] },
      ],
    });
    return filePaths;
  });
  handle('brandy-plugins-sort', (_w, paths: string[]) => {
    const found = new Set(paths.filter((file) => plugins.isPlugin(file)));
    return { plugins: [...found], skills: paths.filter((file) => !found.has(file)) };
  });
  handle('brandy-plugins-files', (_w, name: string) => plugins.files(name));
  handle('brandy-plugins-save', (_w, plugin: OwnPlugin, before?: string) =>
    plugins.save(plugin, before)
  );
  handle('brandy-markets', () => markets.list());
  handle('brandy-markets-add', (_w, source: string) => markets.add(source));
  handle('brandy-markets-remove', (_w, source: string) => markets.remove(source));

  handle('brandy-backup-save', async (window) => {
    const day = new Date().toLocaleDateString('sv');
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'Save a backup',
      defaultPath: path.join(app.getPath('documents'), `Brandy Agents ${day}.brandybackup`),
      filters: [{ name: 'Brandy Agents backup', extensions: ['brandybackup'] }],
    });
    if (canceled || !filePath) return null;
    await fs.promises.writeFile(filePath, makeBackup(configDir));
    return filePath;
  });
  handle('brandy-backup-restore', async (window) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Open a backup',
      properties: ['openFile'],
      filters: [{ name: 'Brandy Agents backup', extensions: ['brandybackup'] }],
    });
    if (canceled || !filePaths[0]) return null;
    const result = restoreBackup(
      configDir,
      await fs.promises.readFile(filePaths[0]),
      defaultWorkingDir
    );
    applyRules(configDir);
    return result;
  });

  handle('brandy-data-state', () => keptData());
  handle('brandy-data-remove', async (window, kinds: DataKind[], uninstall: boolean) => {
    if (kinds.includes('files') && ownFilesFolder()) await shell.trashItem(defaultWorkingDir);
    if (kinds.includes('brands')) removeBrandNotes(configDir);
    if (uninstall || kinds.includes('settings')) setOpenAtLogin(false);
    if (uninstall || kinds.includes('settings')) await chrome.disconnect();
    if (uninstall) await outside.removeAll();
    else await outside.sendAway();
    writePlan(places, { kinds, uninstall });
    await stopWork(window);
    app.relaunch();
    app.exit(0);
  });
  handle('brandy-data-removed', () => takeResult(places));

  handle('brandy-updates-state', () => updates.state());
  handle('brandy-updates-look', () => updates.look());
  handle('brandy-updates-fetch', () => updates.fetch());
  handle('brandy-updates-stop', () => updates.stop());
  handle('brandy-updates-seen', () => updates.seen());
  handle('brandy-updates-change', (_w, settings: { from?: string; automatic?: boolean }) =>
    updates.change(settings)
  );
  handle('brandy-updates-reveal', () => {
    const file = updates.leftFile();
    if (file) shell.showItemInFolder(file);
  });
  handle('brandy-updates-install', async (window) => {
    const install = await prepareInstall(await updates.file());
    updates.installing();
    await chrome.release();
    await outside.sendAway();
    await stopWork(window);
    sealKeys();
    await install();
    app.exit(0);
  });
  updates.begin();

  const ownFolders = {
    settings: configDir,
    logs: path.join(app.getPath('userData'), 'logs'),
    licenses: legalDir,
  };
  handle('brandy-open-own-folder', (_w, folder: keyof typeof ownFolders) =>
    shell.openPath(ownFolders[folder])
  );
  handle('brandy-open-privacy-note', () => shell.openPath(path.join(legalDir, 'privacy.html')));
  handle('brandy-sign-ins-ended', () => signIns.ended());
  handle('brandy-logins-can-save', () => logins.canSave());
  handle('brandy-logins-list', () => logins.list());
  handle('brandy-logins-save', (_w, login: NewLogin) => logins.save(login));
  handle('brandy-logins-remove', (_w, id: string) => logins.remove(id));
  handle('brandy-logins-copy', async (window, id: string) => {
    const allowed = await lock.confirm(handleOf(window), 'Copy the password');
    if (allowed) await logins.copyPassword(id);
    return allowed;
  });
  handle('brandy-logins-let-agents', (_w, id: string, may: boolean) =>
    logins.letAgents(id, may === true)
  );
  ipcMain.on('brandy-lock-at-start', (event) => {
    event.returnValue = lock.state();
  });
  handle('brandy-lock-is-there', () => lock.isThere());
  handle('brandy-lock-change', (window, settings: LockSettings) =>
    lock.change(settings, handleOf(window))
  );
  handle('brandy-lock-now', () => lock.lock());
  handle('brandy-lock-unlock', (window) => lock.unlock(handleOf(window)));
  handle('brandy-lock-windows-settings', () => shell.openExternal('ms-settings:signinoptions'));
  void app.whenReady().then(() => powerMonitor.on('lock-screen', () => lock.lock()));
  handle('brandy-account-state', () => account.state());
  handle('brandy-account-look', () => account.look());
  handle('brandy-account-connect', async (window, need: AccountNeed) => {
    const state = await account.connect(need);
    if (!window.isDestroyed() && state.step === 'in') show(window);
    return state;
  });
  handle('brandy-account-open-again', () => account.openAgain());
  handle('brandy-account-cancel', () => account.cancel());
  handle('brandy-account-refresh', () => account.refresh());
  handle('brandy-account-updates', (_w, updates: boolean) => account.setUpdates(updates));
  handle('brandy-account-sign-out', () => account.signOut());
  handle('brandy-background-get', () => background.get());
  handle('brandy-background-set', (_w, settings: BackgroundSettings) => {
    background.set(settings);
    if (settings.whenClosed === 'keep') ensureTray();
  });
  handle('brandy-background-listen', (window) => background.listens(window));
  handle('brandy-background-close', (window, choice: 'keep' | 'quit', remember: boolean) => {
    if (remember) background.set({ ...background.get(), whenClosed: choice });
    if (choice === 'keep' && ensureTray()) window.hide();
    else app.quit();
  });
  handle('brandy-windows-page', (_w, page: keyof typeof WINDOWS_PAGES) =>
    shell.openExternal(WINDOWS_PAGES[page])
  );
  void app.whenReady().then(() => {
    browser.begin();
    browserDoor.open(configDir);
  });
  handle('brandy-browser', () => browser.state());
  handle('brandy-browser-open', (_w, address?: string) => browser.open(address));
  handle('brandy-browser-go', (_w, id: number, typed: string) => browser.go(id, typed));
  handle('brandy-browser-move', (_w, id: number, move: BrowserMove) => browser.move(id, move));
  handle('brandy-browser-share', (_w, id: number, shared: boolean) =>
    browser.share(id, shared === true)
  );
  handle('brandy-browser-place', (window, box: Box | null) =>
    browser.place(window, box && !lock.state().locked ? scaled(box, window) : null)
  );
  handle('brandy-browser-picture', (_w, id: number) => browser.picture(id));
  handle('brandy-browser-clear', () => browser.clear());
  handle('brandy-browser-logins', (_w, id: number) => logins.at(browser.siteOf(id)));
  handle('brandy-browser-fill-in', (_w, id: number, login: string) =>
    browser.fillIn(id, logins.secretOf(login))
  );
  handle('brandy-terminals', () => terminals.list());
  handle('brandy-terminal-open', (_w, placeId: string) =>
    terminals.open(placeId, folderOf(placeId))
  );
  handle('brandy-terminal-look', (_w, id: string) => terminals.look(id));
  handle('brandy-terminal-write', (_w, id: string, data: string) => terminals.write(id, data));
  handle('brandy-terminal-resize', (_w, id: string, cols: number, rows: number) =>
    terminals.resize(id, cols, rows)
  );
  handle('brandy-terminal-drew', (_w, id: string, upTo: number) => terminals.drew(id, upTo));
  handle('brandy-terminal-close', (_w, id: string) => terminals.close(id));
  handle('brandy-shared-tools-run', () => sharedTools.running());
  handle('brandy-ram-use', () => ram.use());
  handle('brandy-ram-saves', () => ram.saves());
  handle('brandy-ram-set-saves', (_w, save: boolean) => ram.setSaves(save));
  handle('brandy-ram-tight', () => ram.isTight());
  handle('brandy-ram-rest-model', () => localEngine.rest());
  handle('brandy-read-site', (_w, address: string) =>
    readSite(address, (url) => net.fetch(url, { signal: AbortSignal.timeout(20000) }))
  );
  handle('brandy-look-get', (_w, brandId: string) => getLook(configDir, brandId));
  handle('brandy-look-set', (_w, brandId: string, patch: Partial<Look>) =>
    setLook(configDir, brandId, patch)
  );
  handle('brandy-look-site', (_w, brandId: string, address: string) =>
    lookFromSite(configDir, binDir, brandId, address)
  );
  handle('brandy-look-logo', async (window, brandId: string) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose your logo',
      properties: ['openFile'],
      filters: [{ name: 'Pictures', extensions: LOGO_ENDINGS }],
    });
    return canceled || !filePaths[0] ? null : takeLogo(configDir, brandId, filePaths[0]);
  });
  handle('brandy-key-refusal', (_w, service: string, key: string) =>
    keyRefusal(service, key, (url, init) =>
      net.fetch(url, { ...init, signal: AbortSignal.timeout(20000) })
    )
  );
  handle('brandy-service-facts', () => online.facts());
  handle('brandy-chatgpt-state', () => chatgpt.state());
  handle('brandy-chatgpt-connect', async (window, another?: boolean) => {
    const state = await chatgpt.connect(another);
    if (!window.isDestroyed()) show(window);
    return state;
  });
  handle('brandy-chatgpt-cancel', () => chatgpt.cancel());
  handle('brandy-chatgpt-sign-out', () => chatgpt.signOut());
  handle('brandy-chatgpt-use', (_w, chat: string) => chatgptUse.state(chat));
  handle('brandy-usage', () => usage.report());
  handle('brandy-cloud-state', () => cloud.state());
  handle('brandy-cloud-connect', async (window) => {
    const state = await cloud.connect();
    if (!window.isDestroyed() && state.step === 'in') show(window);
    return state;
  });
  handle('brandy-cloud-cancel', () => cloud.cancel());
  handle('brandy-cloud-refresh', () => cloud.refresh());
  handle('brandy-cloud-sign-out', () => cloud.signOut());
  handle('brandy-claude-state', () => claude.state());
  handle('brandy-claude-look', () => claude.look());
  handle('brandy-claude-connect', async (window) => {
    const state = await claude.connect();
    if (!window.isDestroyed() && state.step === 'in') show(window);
    return state;
  });
  handle('brandy-claude-cancel', () => claude.cancel());
  handle('brandy-claude-gauge', (_w, chat: string) => readClaudeGauge(configDir, chat));
  handle('brandy-claude-names', () => readClaudeNames(configDir));
  handle('brandy-plan-states', () => planPrograms.states());
  handle('brandy-plan-connect', async (window, kind: PlanKind) => {
    const state = await planPrograms.of(kind).connect();
    if (!window.isDestroyed() && state.step === 'in') show(window);
    return state;
  });
  handle('brandy-plan-cancel', (_w, kind: PlanKind) => planPrograms.of(kind).cancel());
  handle('brandy-plan-sign-out', (_w, kind: PlanKind) => planPrograms.of(kind).signOut());
  handle('brandy-chrome-state', () => chrome.state());
  handle('brandy-chrome-connect', () => chrome.connect());
  handle('brandy-chrome-disconnect', () => chrome.disconnect());
  handle('brandy-chrome-extension', () =>
    STORE_URL ? shell.openExternal(STORE_URL) : shell.showItemInFolder(chrome.folder)
  );
  handle('brandy-chrome-ask-first', (_w, on: boolean) => chrome.askFirst(on === true));
  handle('brandy-chrome-forget', (_w, site: string) => chrome.forgetSite(site));
  void chrome.watch((state) => toAllWindows('brandy-chrome-changed', state));
  handle('brandy-register-app', (_w, serverUrl: string) =>
    registerApp(serverUrl, (url, init) => net.fetch(url, init))
  );
  handle('brandy-registry', (_w, query: string) => searchRegistry(query, (url) => net.fetch(url)));

  handle('brandy-notify', (window, note: Parameters<BrandyApi['notify']>[0]) => {
    if (window.isFocused() || !mayNotify(note.kind)) return;
    const route = String(note.route);
    const text = { title: String(note.title), body: String(note.body), silent: !noticeSound() };
    notice(route, text, () => {
      if (window.isDestroyed()) return;
      show(window);
      window.webContents.send('brandy-open-route', route);
    });
  });
}
