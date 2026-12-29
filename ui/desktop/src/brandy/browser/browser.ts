/**
 * The browser in the side panel. The user has tabs here, and agents get tabs of their own. What
 * agents may do in them is the same as in Chrome, and runs through the same code.
 */
import {
  app,
  BaseWindow,
  BrowserWindow,
  clipboard,
  Menu,
  session,
  WebContentsView,
  type Certificate,
  type ContextMenuParams,
  type Input,
  type MenuItemConstructorOptions,
  type Rectangle,
  type Session,
  type WebContents,
} from 'electron';
import type { BrowserMove, BrowserState, BrowserTab, BrowserWish, LoginFill } from '../api';
import { addressOf, plainAgent, problemOf, webAddress } from './address';
import { fillInCode, showsItCode, submitCode } from './fillIn';
import { PageSessionOf, pageCode, Told, type AgentTabs, type PageSession } from './shared';

const PARTITION = 'persist:browser';
const PREFERENCES = {
  partition: PARTITION,
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  backgroundThrottling: false,
};
/** The size of a page while nobody looks at it. */
const ROOM = { x: 0, y: 0, width: 1280, height: 860 };
const MOST_AGENT_TABS = 8;
const MOST_ICON_BYTES = 64_000;
/** What happens so soon after an agent did something is its doing. */
const FOLLOW_MS = 6000;
/** Our code in a page runs apart from the code of the page. */
const APART = 1077;
const SIGNED_IN_MS = 12_000;

const NOT_YOURS =
  'That tab is not yours. Use open for a new one, or ask the user to share theirs: Browser tab of the side panel, menu, "Let agents use this tab".';

export interface Secret {
  site: string;
  name: string;
  password: string;
}

interface Tab {
  id: number;
  view: WebContentsView;
  /** The same as in the view, which loses it when a page closes itself. */
  contents: WebContents;
  /** Where the page is now: in a window of the user, or in the room that nobody sees. */
  home: BaseWindow | null;
  facts: Omit<BrowserTab, 'id' | 'working' | 'back' | 'forward'>;
  page: PageSession;
  acting: { opened: number[]; until: number } | null;
  usedAt: number;
}

let kept: Session | null = null;
export function browserSession(): Session {
  if (kept) return kept;
  kept = session.fromPartition(PARTITION);
  kept.setUserAgent(plainAgent(kept.getUserAgent()));
  const harmless = new Set(['clipboard-sanitized-write', 'fullscreen']);
  kept.setPermissionRequestHandler((_contents, permission, answer) =>
    answer(harmless.has(permission))
  );
  kept.setPermissionCheckHandler((_contents, permission) => harmless.has(permission));
  return kept;
}

const isBusy = ({ acting }: Tab) => !!acting && Date.now() < acting.until;

export class Browser {
  private readonly tabs = new Map<number, Tab>();
  private front: number | null = null;
  private count = 0;
  private shown: { window: BrowserWindow; box: Rectangle } | null = null;
  private room: BaseWindow | null = null;
  private telling: ReturnType<typeof setTimeout> | null = null;
  private readonly followed = new WeakSet<BrowserWindow>();
  private readonly icons = new Map<string, string>();

  constructor(
    private readonly onChange: (state: BrowserState) => void,
    private readonly onWish: (window: BrowserWindow, wish: BrowserWish) => void
  ) {}

  /** Once the app is ready. */
  begin(): void {
    browserSession().on('will-download', (event, item, contents) => {
      const tab = this.tabOf(contents);
      if (!tab || !isBusy(tab)) return;
      event.preventDefault();
      tab.page.notes.push(
        `The page wanted to download "${item.getFilename()}". Only the user can download here, so say where the file is.`
      );
    });
    app.on('window-all-closed', () => this.leaveRoom());
  }

  state(): BrowserState {
    return {
      front: this.front,
      tabs: [...this.tabs.values()].map((tab) => {
        const { navigationHistory } = tab.contents;
        return {
          id: tab.id,
          ...tab.facts,
          working: isBusy(tab) && tab.acting!.until === Infinity,
          back: navigationHistory.canGoBack(),
          forward: navigationHistory.canGoForward(),
        };
      }),
    };
  }

  // ---- What the user does

  open(address = ''): number {
    const tab = this.add();
    this.front = tab.id;
    if (address) this.load(tab, addressOf(address));
    else void tab.contents.loadURL('about:blank').catch(() => {});
    this.changed();
    return tab.id;
  }

  go(id: number, typed: string): void {
    if (typed.trim()) this.load(this.get(id), addressOf(typed));
  }

  move(id: number, move: BrowserMove): void {
    const tab = this.get(id);
    const { contents: webContents } = tab;
    if (move === 'back') webContents.navigationHistory.goBack();
    else if (move === 'forward') webContents.navigationHistory.goForward();
    else if (move === 'stop') webContents.stop();
    else if (move === 'close') this.remove(id);
    else if (move === 'front') this.front = id;
    else if (tab.facts.problem) this.load(tab, tab.facts.url);
    else webContents.reload();
    this.changed();
  }

  share(id: number, shared: boolean): void {
    const tab = this.get(id);
    tab.facts.shared = shared;
    if (!shared) void tab.page.detach();
    this.changed();
  }

  /** The panel says where the page goes, or that there is no room for it now. */
  place(window: BrowserWindow, box: Rectangle | null): void {
    if (!box && this.shown?.window !== window) return;
    this.shown = box && { window, box };
    if (!this.followed.has(window)) {
      this.followed.add(window);
      const again = () => this.arrange();
      for (const name of ['show', 'restore', 'hide', 'minimize'] as const) {
        window.on(name as 'show', again);
      }
      const leave = () => {
        if (this.shown?.window === window) this.shown = null;
        this.arrange();
      };
      window.on('close', leave);
      window.webContents.on('did-start-loading', leave);
    }
    this.arrange();
  }

  hide(): void {
    this.shown = null;
    this.arrange();
  }

  /** What stands in for the page while something of the app lies on top of it. */
  async picture(id: number): Promise<string> {
    const image = await this.get(id).contents.capturePage();
    return `data:image/jpeg;base64,${image.toJPEG(85).toString('base64')}`;
  }

  async clear(): Promise<void> {
    const store = browserSession();
    await store.clearStorageData();
    await store.clearCache();
    await store.clearAuthCache();
    this.icons.clear();
    for (const { contents, facts } of this.tabs.values()) if (facts.url) contents.reload();
  }

  siteOf(id: number): string {
    const { url } = this.get(id).facts;
    return url ? new URL(url).origin : '';
  }

  has(site: string): boolean {
    return [...this.tabs.keys()].some((id) => this.siteOf(id) === site);
  }

  fillIn(id: number, secret: Secret): Promise<LoginFill> {
    return this.inPage<LoginFill>(this.get(id), fillInCode(secret));
  }

  stop(): void {
    for (const id of [...this.tabs.keys()]) this.remove(id);
    this.leaveRoom();
  }

  // ---- What agents do

  /** What the shared code needs to know about tabs. Others than their own stay unknown to agents. */
  forAgents(): AgentTabs {
    const known = (tab: Tab) => tab.facts.shared || tab.facts.session !== '';
    return {
      NOT_YOURS,
      all: async () =>
        [...this.tabs.values()].filter(known).map(({ id, facts }) => ({ id, ...facts })),
      get: async (id) => {
        const tab = this.tabs.get(id);
        return tab && known(tab) ? tab.facts : undefined;
      },
      page: (id) => this.get(id).page,
      note: () => {},
      open: async (agent) => {
        this.makeRoomForAgent();
        const tab = this.add({ session: agent });
        await tab.contents.loadURL('about:blank');
        this.front ??= tab.id;
        this.changed();
        return tab.id;
      },
      openNext: async (from, url) => {
        const { facts, acting } = this.get(from);
        const tab = this.add({ session: facts.session });
        acting?.opened.push(tab.id);
        this.load(tab, url);
      },
      close: async (id) => this.remove(id),
      during: async (id, work) => {
        const tab = this.get(id);
        const mine = { opened: [] as number[], until: Infinity };
        tab.acting = mine;
        tab.usedAt = Date.now();
        this.changed();
        try {
          return { ...(await work()), opened: mine.opened };
        } finally {
          mine.until = Date.now() + FOLLOW_MS;
          this.changed();
        }
      },
    };
  }

  /** Fills a login in for an agent and presses the button, also when the name comes first. */
  async signIn(id: number, secret: Secret): Promise<string> {
    const tab = this.get(id);
    for (let step = 0; step < 2; step++) {
      const filled = await this.fillIn(id, secret);
      if (filled === 'moved') break;
      if (filled === 'none' && step === 0) {
        throw new Told(
          'There is no sign-in form on this page. Open the page for signing in first.'
        );
      }
      if (filled === 'unclear' || filled === 'none') break;
      if (!(await this.inPage<boolean>(tab, submitCode))) await this.enter(tab);
      if (filled === 'password')
        return `Filled in the saved login of ${secret.name || 'the user'}.`;
      await this.untilAsksPassword(tab);
    }
    throw new Told(
      'The login could not be filled in here. Ask the user to sign in themselves in that tab.'
    );
  }

  /** Whether a password that was filled in can be read on the page now. */
  showsPassword(id: number): Promise<boolean> {
    return this.inPage<boolean>(this.get(id), showsItCode);
  }

  private async untilAsksPassword(tab: Tab): Promise<void> {
    const asks = `[...document.querySelectorAll('input[type="password"]')].some((el) => el.checkVisibility())`;
    for (const until = Date.now() + SIGNED_IN_MS; Date.now() < until;) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (await this.inPage<boolean>(tab, asks).catch(() => false)) return;
    }
  }

  private async enter({ contents }: Tab): Promise<void> {
    for (const type of ['keyDown', 'char', 'keyUp'] as const) {
      contents.sendInputEvent({ type, keyCode: 'Enter' });
    }
  }

  private inPage<T>({ contents }: Tab, code: string): Promise<T> {
    return contents.executeJavaScriptInIsolatedWorld(APART, [{ code }]) as Promise<T>;
  }

  private makeRoomForAgent(): void {
    const idle = [...this.tabs.values()]
      .filter((tab) => tab.facts.session && !tab.facts.shared && !isBusy(tab))
      .filter(({ id }) => id !== this.front)
      .sort((a, b) => a.usedAt - b.usedAt);
    for (const { id } of idle.slice(0, Math.max(0, idle.length - MOST_AGENT_TABS + 1))) {
      this.remove(id);
    }
  }

  // ---- Tabs

  private get(id: number): Tab {
    const tab = this.tabs.get(id);
    if (!tab) throw new Told('That tab is closed.');
    return tab;
  }

  private tabOf(contents: WebContents | undefined): Tab | undefined {
    return [...this.tabs.values()].find((tab) => tab.contents === contents);
  }

  private load(tab: Tab, url: string): void {
    tab.facts.url = url;
    // What went wrong comes as an event as well.
    void tab.contents.loadURL(url).catch(() => {});
    this.changed();
  }

  private add(facts: Partial<Tab['facts']> = {}, webContents?: WebContents): Tab {
    browserSession();
    const view = new WebContentsView({
      webPreferences: PREFERENCES,
      ...(webContents && { webContents }),
    });
    view.setBackgroundColor('#ffffff');
    const tab: Tab = {
      id: ++this.count,
      view,
      contents: view.webContents,
      home: null,
      facts: {
        url: '',
        title: '',
        icon: '',
        loading: false,
        session: '',
        shared: false,
        problem: null,
        ...facts,
      },
      page: new PageSessionOf(this.lineTo(view.webContents)),
      acting: null,
      usedAt: Date.now(),
    };
    this.tabs.set(tab.id, tab);
    this.follow(tab);
    this.arrange();
    return tab;
  }

  private remove(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    const ids = [...this.tabs.keys()];
    const next = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1] ?? null;
    this.tabs.delete(id);
    if (this.front === id) this.front = next;
    tab.page.reset();
    if (tab.home && !tab.home.isDestroyed()) tab.home.contentView.removeChildView(tab.view);
    if (!tab.contents.isDestroyed()) tab.contents.close();
    this.changed();
  }

  private lineTo(contents: WebContents) {
    const { debugger: line } = contents;
    return {
      attach: async () => {
        if (contents.isDestroyed()) throw new Told('That tab is closed.');
        if (!line.isAttached()) line.attach('1.3');
      },
      detach: async () => {
        if (!contents.isDestroyed() && line.isAttached()) line.detach();
      },
      send: (method: string, params: Record<string, unknown>, sessionId?: string) =>
        contents.isDestroyed()
          ? Promise.reject(new Told('That tab is closed.'))
          : line.sendCommand(method, params, sessionId),
      code: async () => pageCode,
    };
  }

  private follow(tab: Tab): void {
    const { contents, facts, page } = tab;
    const at = () => {
      facts.url = webAddress(contents.getURL()) ?? '';
      facts.title = contents.getTitle();
      this.changed();
    };
    contents.debugger.on('message', (_event, method, params, sessionId) =>
      page.onEvent(sessionId || undefined, method, params)
    );
    contents.debugger.on('detach', () => page.reset());
    contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) facts.problem = null;
    });
    contents.on('did-navigate', () => {
      facts.icon = '';
      at();
    });
    contents.on('did-navigate-in-page', at);
    contents.on('page-title-updated', at);
    contents.on('page-favicon-updated', (_event, [icon]) => void this.useIcon(tab, icon));
    contents.on('did-start-loading', () => {
      facts.loading = true;
      this.changed();
    });
    contents.on('did-stop-loading', () => {
      facts.loading = false;
      this.changed();
    });
    contents.on('did-fail-load', (_event, code, _text, url, isMainFrame) => {
      // -3 is a page that was left before it came.
      if (!isMainFrame || code === -3) return;
      facts.url = webAddress(url) ?? facts.url;
      facts.problem = problemOf(code);
      facts.title = '';
      this.changed();
    });
    contents.on('render-process-gone', () => {
      facts.problem = 'crashed';
      this.changed();
    });
    contents.on('will-navigate', (event) => {
      if (!webAddress(event.url)) event.preventDefault();
    });
    contents.on('will-prevent-unload', (event) => event.preventDefault());
    contents.on('select-client-certificate', (event, _url, _list, answer) => {
      event.preventDefault();
      // The types leave out that nothing means none.
      (answer as (none?: Certificate) => void)();
    });
    contents.on('destroyed', () => this.remove(tab.id));
    contents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && this.onKey(tab, input)) event.preventDefault();
    });
    contents.on('context-menu', (_event, params) => this.menu(tab, params));
    contents.setWindowOpenHandler(({ url, disposition }) => {
      if (url && url !== 'about:blank' && !webAddress(url)) return { action: 'deny' };
      return {
        action: 'allow',
        outlivesOpener: true,
        createWindow: (options) => {
          const { webContents } = options as { webContents?: WebContents };
          const opened = this.add({ session: facts.session }, webContents);
          if (isBusy(tab)) tab.acting!.opened.push(opened.id);
          else if (disposition !== 'background-tab') this.front = opened.id;
          if (!webContents) this.load(opened, url);
          this.changed();
          return opened.contents;
        },
      };
    });
  }

  private async useIcon(tab: Tab, address: string): Promise<void> {
    if (!webAddress(address)) return;
    if (!this.icons.has(address)) {
      const response = await browserSession()
        .fetch(address)
        .catch(() => null);
      const type = response?.headers.get('content-type') ?? '';
      const bytes = response?.ok && type.startsWith('image/') ? await response.arrayBuffer() : null;
      const fits = bytes && bytes.byteLength <= MOST_ICON_BYTES;
      this.icons.set(
        address,
        fits ? `data:${type};base64,${Buffer.from(bytes).toString('base64')}` : ''
      );
    }
    tab.facts.icon = this.icons.get(address)!;
    this.changed();
  }

  // ---- Where the pages are

  private arrange(): void {
    const window = this.shown?.window;
    const canShow = window && !window.isDestroyed() && window.isVisible() && !window.isMinimized();
    for (const tab of this.tabs.values()) {
      const isShown = canShow && tab.id === this.front && !!tab.facts.url && !tab.facts.problem;
      const home = isShown ? window : this.hiddenRoom();
      if (tab.home !== home) {
        if (tab.home && !tab.home.isDestroyed()) tab.home.contentView.removeChildView(tab.view);
        home.contentView.addChildView(tab.view);
        tab.home = home;
      }
      tab.view.setBounds(isShown ? this.shown!.box : ROOM);
    }
  }

  /** Pages go on working in a window that was never shown. In a hidden part of a shown one they stop. */
  private hiddenRoom(): BaseWindow {
    if (!this.room || this.room.isDestroyed()) {
      this.room = new BaseWindow({ show: false, skipTaskbar: true, ...ROOM });
    }
    return this.room;
  }

  private leaveRoom(): void {
    if (this.room && !this.room.isDestroyed()) this.room.destroy();
    this.room = null;
  }

  private changed(): void {
    this.arrange();
    this.telling ??= setTimeout(() => {
      this.telling = null;
      this.onChange(this.state());
    }, 40);
  }

  // ---- Keys and the menu

  private wish(wish: BrowserWish): void {
    const window = this.shown?.window;
    if (!window || window.isDestroyed()) return;
    window.webContents.focus();
    this.onWish(window, wish);
  }

  private onKey(tab: Tab, { key, control, meta, alt, shift }: Input): boolean {
    const { contents: webContents } = tab;
    const command = process.platform === 'darwin' ? meta : control;
    if (alt && !command && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      this.move(tab.id, key === 'ArrowLeft' ? 'back' : 'forward');
      return true;
    }
    if (key === 'F5') {
      this.move(tab.id, 'reload');
      return true;
    }
    if (!command || alt) return false;
    const work: Record<string, () => unknown> = {
      r: () => (shift ? webContents.reloadIgnoringCache() : this.move(tab.id, 'reload')),
      l: () => this.wish({ type: 'address' }),
      w: () => this.move(tab.id, 'close'),
      t: () => {
        this.open();
        this.wish({ type: 'address' });
      },
      '0': () => webContents.setZoomLevel(0),
      '-': () => webContents.setZoomLevel(Math.max(-4, webContents.getZoomLevel() - 0.5)),
      '=': () => webContents.setZoomLevel(Math.min(4, webContents.getZoomLevel() + 0.5)),
      '+': () => webContents.setZoomLevel(Math.min(4, webContents.getZoomLevel() + 0.5)),
    };
    const doIt = work[key.toLowerCase()];
    doIt?.();
    return !!doIt;
  }

  private menu(tab: Tab, params: ContextMenuParams): void {
    const { contents: webContents } = tab;
    const { linkURL, selectionText, isEditable, mediaType, x, y, editFlags } = params;
    const link = webAddress(linkURL);
    const text = selectionText.trim();
    const line: MenuItemConstructorOptions = { type: 'separator' };
    const items: MenuItemConstructorOptions[] = [
      ...(link
        ? [
            { label: 'Open in a new tab', click: () => void this.open(link) },
            { label: 'Copy the link', click: () => void clipboard.writeText(link) },
            line,
          ]
        : []),
      ...(mediaType === 'image'
        ? [{ label: 'Copy the picture', click: () => webContents.copyImageAt(x, y) }, line]
        : []),
      ...(isEditable
        ? [
            { label: 'Cut', enabled: editFlags.canCut, click: () => webContents.cut() },
            { label: 'Copy', enabled: editFlags.canCopy, click: () => webContents.copy() },
            { label: 'Paste', enabled: editFlags.canPaste, click: () => webContents.paste() },
            line,
          ]
        : text
          ? [
              { label: 'Copy', click: () => webContents.copy() },
              {
                label: 'Ask about this',
                click: () => this.wish({ type: 'ask', id: tab.id, text }),
              },
              line,
            ]
          : []),
      { label: 'Back', click: () => this.move(tab.id, 'back') },
      { label: 'Reload', click: () => this.move(tab.id, 'reload') },
    ];
    const window = this.shown?.window;
    if (window) Menu.buildFromTemplate(items).popup({ window });
  }
}
