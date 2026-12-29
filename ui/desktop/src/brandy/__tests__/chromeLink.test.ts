import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChromeLink, EXTENSION_IDS, type Setup } from '../chromeLink';

const brandy = path.join(__dirname, '../../../../../brandy');
const extension = path.join(brandy, 'chrome-extension');
const tools = path.join(brandy, 'marketing-tools/src');
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const { version, key } = read(path.join(extension, 'manifest.json'));

let home: string;
let setup: Setup;
let open: ChildProcess[];

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-chrome-'));
  open = [];
  setup = {
    configDir: path.join(home, 'agent/config'),
    dataRoot: path.join(home, 'agent'),
    home,
    program: '/app/bin/brandy-tools',
    extension,
    platform: 'linux',
  };
});
afterEach(() => {
  open.forEach((child) => child.kill());
  fs.rmSync(home, { recursive: true, force: true });
});

const place = (browser: string) =>
  path.join(home, '.config', browser, 'NativeMessagingHosts/com.hibrandy.agents.json');
const install = (browser: string) =>
  fs.mkdirSync(path.join(home, '.config', browser), { recursive: true });

/** Does what Chrome does: starts our program, says who it is and hears what comes back. */
async function browser(hello: { browser: string; version: string; paused?: boolean }) {
  const child = spawn(
    process.execPath,
    [path.join(tools, 'main.js'), `chrome-extension://${EXTENSION_IDS[0]}/`],
    { env: { ...process.env, BRANDY_CONFIG_DIR: setup.configDir } }
  );
  open.push(child);
  const heard: { action?: string }[] = [];
  child.stdout.on('data', (chunk: Buffer) => {
    for (let at = 0; at < chunk.length; at += 4 + chunk.readUInt32LE(at)) {
      heard.push(JSON.parse(chunk.toString('utf8', at + 4, at + 4 + chunk.readUInt32LE(at))));
    }
  });
  const body = Buffer.from(JSON.stringify({ hello: { paused: false, ...hello } }));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  child.stdin.write(Buffer.concat([head, body]));
  await vi.waitFor(() => expect(heard).toHaveLength(1), 5000);
  return { child, heard };
}

describe('the connection to Chrome', () => {
  it('lets in exactly the extension that comes with the app', () => {
    const list = `EXTENSION_IDS = [${EXTENSION_IDS.map((one) => `'${one}'`).join(', ')}];`;
    expect(fs.readFileSync(path.join(tools, 'chrome/place.js'), 'utf8')).toContain(list);
    const id = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
    expect(EXTENSION_IDS).toContain(
      id.replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)))
    );
  });

  it('is set up only for the browsers on this computer', async () => {
    install('google-chrome');
    const chrome = new ChromeLink(setup);
    expect((await chrome.state()).on).toBe(false);
    await chrome.connect();
    expect(read(place('google-chrome'))).toMatchObject({
      name: 'com.hibrandy.agents',
      path: '/app/bin/brandy-tools',
      type: 'stdio',
      allowed_origins: [`chrome-extension://${EXTENSION_IDS[0]}/`],
    });
    expect(fs.existsSync(path.join(home, '.config/chromium'))).toBe(false);
    expect(await chrome.state()).toMatchObject({
      on: true,
      browsers: [],
      sites: [],
      askFirst: true,
    });
    expect(read(path.join(chrome.folder, 'manifest.json')).version).toBe(version);

    await chrome.disconnect();
    expect(fs.existsSync(place('google-chrome'))).toBe(false);
    expect((await chrome.state()).on).toBe(false);
  });

  it('says so when there is no browser it can use', async () => {
    const chrome = new ChromeLink(setup);
    await expect(chrome.connect()).rejects.toThrow('Chrome is not on this computer');
    expect((await chrome.state()).on).toBe(false);
  });

  it('uses the registry on Windows, also when a key is already gone', async () => {
    const run = vi.fn(async (_file: string, args: string[]) => {
      if (args[0] === 'delete' && args[1].includes('Edge')) throw new Error('not there');
    });
    const chrome = new ChromeLink({ ...setup, platform: 'win32', run });
    await chrome.connect();
    const file = path.join(setup.configDir, 'brandy/chrome/host.json');
    expect(read(file).path).toBe('/app/bin/brandy-tools');
    expect(run).toHaveBeenCalledWith('reg.exe', [
      'add',
      'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.hibrandy.agents',
      '/ve',
      '/t',
      'REG_SZ',
      '/d',
      file,
      '/f',
    ]);
    run.mockClear();
    await chrome.disconnect();
    expect(run.mock.calls.map(([, args]) => args[0])).toEqual(['delete', 'delete', 'delete']);
  });

  it('puts the new version of the extension and of the app in place at the next start', async () => {
    install('google-chrome');
    await new ChromeLink(setup).connect();
    const { folder } = new ChromeLink(setup);
    fs.writeFileSync(path.join(folder, 'manifest.json'), '{"version":"0.0.1"}');
    fs.writeFileSync(path.join(folder, 'old.js'), '');
    await new ChromeLink({ ...setup, program: '/moved/brandy-tools' }).start();
    expect(read(path.join(folder, 'manifest.json')).version).toBe(version);
    expect(fs.existsSync(path.join(folder, 'old.js'))).toBe(false);
    expect(read(place('google-chrome')).path).toBe('/moved/brandy-tools');
  });

  it('touches nothing at the start while Chrome is not connected', async () => {
    install('google-chrome');
    await new ChromeLink(setup).start();
    expect(fs.readdirSync(home)).toEqual(['.config']);
    expect(fs.existsSync(place('google-chrome'))).toBe(false);
  });

  it('shows the browsers that answer and lets go of them', async () => {
    install('google-chrome');
    const chrome = new ChromeLink(setup);
    await chrome.connect();
    const { child } = await browser({ browser: 'Google Chrome', version });
    const links = path.join(setup.configDir, 'brandy/chrome/links');
    fs.writeFileSync(
      path.join(links, '1.json'),
      JSON.stringify({ browser: 'Gone', pid: process.pid, place: path.join(home, 'x'), token: 'x' })
    );
    expect((await chrome.state()).browsers).toEqual([
      { name: 'Google Chrome', version, paused: false },
    ]);
    const closed = new Promise((resolve) => child.on('exit', resolve));
    await chrome.release();
    expect(await closed).toBe(0);
    expect(await chrome.state()).toMatchObject({ on: true, browsers: [] });
  });

  it('tells a browser with an old extension once to load the new one', async () => {
    install('google-chrome');
    const chrome = new ChromeLink(setup);
    await chrome.connect();
    const { heard } = await browser({ browser: 'Google Chrome', version: '0.0.1' });
    const seen = vi.fn();
    void chrome.watch(seen);
    await vi.waitFor(
      () => expect(heard.some(({ action }) => action === 'reload')).toBe(true),
      5000
    );
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(heard.filter(({ action }) => action === 'reload')).toHaveLength(1);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('keeps the other settings when a site is taken off the list', async () => {
    install('google-chrome');
    const chrome = new ChromeLink(setup);
    await chrome.connect();
    const file = path.join(setup.configDir, 'brandy/chrome/sites.json');
    fs.writeFileSync(file, JSON.stringify({ sites: { 'x.com': '1', 'a.com': '2' } }));
    chrome.askFirst(false);
    chrome.forgetSite('x.com');
    expect(await chrome.state()).toMatchObject({ sites: ['a.com'], askFirst: false });
  });
});
