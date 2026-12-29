/**
 * Lets the agents work in the user's Chrome. Chrome itself starts our small program, and only for
 * our extension. So no port is open, and no website or other program can join in.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { ChromeState } from './api';

type Platform = typeof process.platform;

const HOST = 'com.hibrandy.agents';

/** The same list as in brandy/marketing-tools/src/chrome/place.js. The Chrome Web Store gives a new id. */
export const EXTENSION_IDS = ['lmcaifjaaliegiolkacnigboagfmpgni'];
/** Empty until the extension is in the Chrome Web Store. Until then people load it from a folder. */
export const STORE_URL = '';

/** Brave looks in the place of Chrome on Windows. */
const REGISTRY = ['Google\\Chrome', 'Microsoft\\Edge', 'Chromium'].map(
  (browser) => `HKCU\\Software\\${browser}\\NativeMessagingHosts\\${HOST}`
);
const FOLDERS: Partial<Record<Platform, string[]>> = {
  darwin: ['Google/Chrome', 'Microsoft Edge', 'BraveSoftware/Brave-Browser', 'Chromium'].map(
    (browser) => `Library/Application Support/${browser}`
  ),
  linux: ['google-chrome', 'microsoft-edge', 'BraveSoftware/Brave-Browser', 'chromium'].map(
    (browser) => `.config/${browser}`
  ),
};

interface Link {
  browser: string;
  version: string;
  paused: boolean;
  pid: number;
  place: string;
  token: string;
  /** The browser of the app itself, which agents reach in the same way. */
  own?: boolean;
}
interface Sites {
  askFirst?: boolean;
  sites?: Record<string, string>;
}

export interface Setup {
  configDir: string;
  dataRoot: string;
  home: string;
  /** The program that Chrome starts. */
  program: string;
  /** The extension as it came with this version of the app. */
  extension: string;
  platform?: Platform;
  run?: (file: string, args: string[]) => Promise<unknown>;
}

const runQuietly = (file: string, args: string[]) =>
  new Promise<void>((resolve, reject) =>
    execFile(file, args, { windowsHide: true, timeout: 10_000 }, (error) =>
      error ? reject(error) : resolve()
    )
  );

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}
function write(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(part, JSON.stringify(value, null, 2));
  fs.renameSync(part, file);
}
const runs = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return (error as { code?: string }).code === 'EPERM';
  }
};

/** Whether one connected browser answers. After "quit" or "reload" its program closes the line. */
function talk({ place, token }: Link, action?: 'quit' | 'reload'): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const socket = connect(place, () => socket.write(`${JSON.stringify({ token })}\n`));
    socket.setTimeout(2000, () => socket.destroy());
    socket.once('data', () => {
      answered = true;
      if (action) socket.write(`${JSON.stringify({ id: 1, action })}\n`);
      else socket.destroy();
    });
    socket.on('error', () => {});
    socket.on('close', () => resolve(answered));
  });
}

const filesIn = (dir: string) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();

function isCopy(of: string, dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  const files = filesIn(of);
  return (
    files.join() === filesIn(dir).join() &&
    files.every((file) =>
      fs.readFileSync(path.join(of, file)).equals(fs.readFileSync(path.join(dir, file)))
    )
  );
}

export class ChromeLink {
  private readonly dir: string;
  private readonly platform: Platform;
  private readonly run: NonNullable<Setup['run']>;
  private readonly answered = new Set<string>();
  private readonly renewed = new Set<string>();
  /** Where people pick the extension from. It stays in one place when the app moves or updates. */
  readonly folder: string;

  constructor(private readonly setup: Setup) {
    this.dir = path.join(setup.configDir, 'brandy', 'chrome');
    this.folder = path.join(setup.dataRoot, 'chrome-extension');
    this.platform = setup.platform ?? process.platform;
    this.run = setup.run ?? runQuietly;
  }

  private file = (name: string) => path.join(this.dir, `${name}.json`);
  private isOn = () => readJson<{ on: boolean }>(this.file('state'))?.on === true;
  private sites = () => readJson<Sites>(this.file('sites')) ?? {};

  private async links(): Promise<Link[]> {
    const dir = path.join(this.dir, 'links');
    if (!fs.existsSync(dir)) return [];
    const links = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson<Link>(path.join(dir, name)))
      .filter((link): link is Link => !!link?.place && !link.own && runs(link.pid));
    // After a power cut the files are still there, and other programs can have the same numbers.
    for (const link of links) {
      if (!this.answered.has(link.place) && (await talk(link))) this.answered.add(link.place);
    }
    return links.filter((link) => this.answered.has(link.place));
  }

  async state(): Promise<ChromeState> {
    const on = this.isOn();
    const { askFirst = true, sites = {} } = this.sites();
    return {
      on,
      browsers: on
        ? (await this.links()).map(({ browser, version, paused }) => ({
            name: browser,
            version,
            paused,
          }))
        : [],
      sites: Object.keys(sites).sort(),
      askFirst,
      inStore: STORE_URL !== '',
      folder: this.folder,
    };
  }

  /** The browsers on this computer, by the file or registry key where each looks for our program. */
  private browserFolders = () =>
    (FOLDERS[this.platform] ?? [])
      .map((folder) => path.join(this.setup.home, folder))
      .filter((folder) => fs.existsSync(folder))
      .map((folder) => path.join(folder, 'NativeMessagingHosts', `${HOST}.json`));

  private async register(): Promise<void> {
    const manifest = {
      name: HOST,
      description: 'Lets the agents of Brandy Agents work in their own tabs',
      path: this.setup.program,
      type: 'stdio',
      allowed_origins: EXTENSION_IDS.map((id) => `chrome-extension://${id}/`),
    };
    if (this.platform === 'win32') {
      const file = this.file('host');
      write(file, manifest);
      for (const key of REGISTRY) {
        await this.run('reg.exe', ['add', key, '/ve', '/t', 'REG_SZ', '/d', file, '/f']);
      }
      return;
    }
    const files = this.browserFolders();
    if (files.length === 0) throw new Error('Chrome is not on this computer. Install it first.');
    for (const file of files) write(file, manifest);
  }

  private async unregister(): Promise<void> {
    for (const file of this.browserFolders()) fs.rmSync(file, { force: true });
    if (this.platform !== 'win32') return;
    // A key that is not there counts as an error, and is just as good.
    for (const key of REGISTRY) await this.run('reg.exe', ['delete', key, '/f']).catch(() => {});
  }

  private putExtension(): void {
    if (isCopy(this.setup.extension, this.folder)) return;
    fs.rmSync(this.folder, { recursive: true, force: true });
    fs.cpSync(this.setup.extension, this.folder, { recursive: true });
  }

  /** A browser that is open keeps the extension it started with until it hears of a new one. */
  private async renew(): Promise<void> {
    const ours = readJson<Link>(path.join(this.setup.extension, 'manifest.json'))?.version;
    for (const link of await this.links()) {
      if (link.version === ours || this.renewed.has(link.browser)) continue;
      this.renewed.add(link.browser);
      await talk(link, 'reload');
    }
  }

  /** At each start: the app may be somewhere else now, or a new version. */
  async start(): Promise<void> {
    if (!this.isOn()) return;
    this.putExtension();
    await this.register();
  }

  async connect(): Promise<void> {
    this.putExtension();
    await this.register();
    write(this.file('state'), { on: true });
  }

  /** Lets go of the app's files, so that an update or the uninstaller can replace them. */
  async release(): Promise<void> {
    if (!this.isOn()) return;
    const links = await this.links();
    await this.unregister();
    await Promise.all(links.map((link) => talk(link, 'quit')));
  }

  /**
   * The folder stays, because Chrome complains at each start when its extension is gone. The list of
   * sites stays too, because it also counts for the browser of the app.
   */
  async disconnect(): Promise<void> {
    await this.release();
    for (const name of ['state', 'last', 'host']) fs.rmSync(this.file(name), { force: true });
  }

  askFirst(on: boolean): void {
    write(this.file('sites'), { ...this.sites(), askFirst: on });
  }
  forgetSite(site: string): void {
    const { sites = {}, ...rest } = this.sites();
    write(this.file('sites'), {
      ...rest,
      sites: Object.fromEntries(Object.entries(sites).filter(([name]) => name !== site)),
    });
  }

  async watch(onChange: (state: ChromeState) => void): Promise<never> {
    for (let before = ''; ; await sleep(1000)) {
      const state = await this.state();
      const now = JSON.stringify(state);
      if (now !== before) onChange(state);
      before = now;
      if (state.on) await this.renew();
    }
  }
}
