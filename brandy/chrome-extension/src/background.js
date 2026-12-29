// Keeps the line to the Brandy Agents app open and passes on what it asks for.
import { actionsOn } from './actions.js';
import { Told } from './page-session.js';
import * as tabs from './tabs.js';

const ACTIONS = actionsOn(tabs);
const APP = 'com.hibrandy.agents';
const WORKING_MS = 20_000;

let port = null;
let problem = 'starting';
let lastWork = 0;
const parts = new Map();

const paused = async () => !!(await chrome.storage.local.get('paused')).paused;

function browserName() {
  const brands = (navigator.userAgentData?.brands ?? []).map(({ brand }) => brand);
  const names = ['Microsoft Edge', 'Brave', 'Opera', 'Vivaldi', 'Google Chrome'];
  return names.find((name) => brands.includes(name)) ?? 'Chromium';
}
const hello = async () => ({ hello: { version: chrome.runtime.getManifest().version, browser: browserName(), paused: await paused() } });

function connect() {
  if (port) return;
  const mine = (port = chrome.runtime.connectNative(APP));
  mine.onMessage.addListener((message) => {
    problem = '';
    void receive(mine, message);
  });
  mine.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message ?? '';
    problem = /not found/i.test(error) ? 'no-app' : 'closed';
    if (port === mine) port = null;
    void badge();
  });
  void hello().then((message) => mine.postMessage(message));
}

/** Chrome takes at most 1 MB at once from the app, so long messages come in parts. */
async function receive(from, message) {
  if (message.part !== undefined) {
    const list = parts.get(message.of) ?? [];
    list.push(message.part);
    if (!message.last) return void parts.set(message.of, list);
    parts.delete(message.of);
    return receive(from, JSON.parse(list.join('')));
  }
  if (message.welcome) return badge();
  const { id, action, args } = message;
  const reply = (answer) => {
    try {
      from.postMessage({ id, ...answer });
    } catch {
      // The app closed while the page was still busy.
    }
  };
  if (action === 'reload') return chrome.runtime.reload();
  if (await paused()) return reply({ error: 'The user paused Brandy in Chrome. Stop working in Chrome and tell them. They can press Go on in the Brandy button there.' });
  if (!Object.hasOwn(ACTIONS, action)) return reply({ error: 'The Brandy extension in Chrome is too old for this. Ask the user to update it.' });
  lastWork = Date.now();
  void badge();
  try {
    reply({ result: await ACTIONS[action](args ?? {}) });
  } catch (error) {
    if (!(error instanceof Told)) console.warn('[Brandy]', action, error);
    reply({ error: error instanceof Told ? error.message : `That did not work in Chrome: ${error?.message ?? error}` });
  } finally {
    lastWork = Date.now();
  }
}

async function pause(on) {
  await chrome.storage.local.set({ paused: on });
  if (on) await tabs.letGo();
  port?.postMessage(await hello());
  await badge();
}

async function badge() {
  const stopped = await paused();
  await chrome.action.setBadgeBackgroundColor({ color: stopped ? '#6b6b6b' : '#ff6a1a' });
  await chrome.action.setBadgeText({ text: stopped ? 'II' : '' });
}

const isWebPage = (url) => /^https?:/.test(url ?? '') && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(url);

const ASKED = {
  async state() {
    connect();
    const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
    const list = await tabs.all();
    return {
      connected: !!port && !problem,
      problem,
      paused: await paused(),
      working: Date.now() - lastWork < WORKING_MS,
      tabs: list,
      current: current && { id: current.id, title: current.title, web: isWebPage(current.url), mine: list.some(({ id }) => id === current.id) },
    };
  },
  async share({ tab }) {
    const { url, title } = await chrome.tabs.get(tab);
    if (isWebPage(url)) await tabs.add(tab, { shared: true, url, title });
  },
  async takeBack({ tab }) {
    await tabs.release(tab);
    await chrome.tabs.ungroup(tab).catch(() => {});
  },
  async show({ tab }) {
    const { windowId } = await chrome.tabs.update(tab, { active: true });
    await chrome.windows.update(windowId, { focused: true });
  },
  pause: ({ on }) => pause(on),
};

// Only the extension's own window may ask. Web pages have no way in: there is no
// externally_connectable, and nothing of the extension is reachable from a page.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.tab || !Object.hasOwn(ASKED, message?.ask)) return false;
  ASKED[message.ask](message).then(
    (result) => reply({ result }),
    (error) => reply({ error: String(error?.message ?? error) })
  );
  return true;
});

tabs.listen(() => void pause(true));
chrome.runtime.onInstalled.addListener(connect);
chrome.runtime.onStartup.addListener(connect);
chrome.alarms.onAlarm.addListener(connect);
void chrome.alarms.create('connect', { periodInMinutes: 0.5 });
connect();
void badge();
