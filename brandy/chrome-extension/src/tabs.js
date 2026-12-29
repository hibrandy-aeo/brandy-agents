// Which tabs agents may touch: the ones they opened, and the ones the person handed over.
// Every other tab stays unknown to them.
import { PageSession, Told } from './page-session.js';

export const NOT_YOURS =
  'That tab is not yours. Use open for a new one, or ask the user to hand over theirs: Brandy button in Chrome, then "Let Brandy use this tab".';

const GROUP = { title: 'Brandy', color: 'orange' };
const FOLLOW_MS = 6000;

/** tabId -> { session, shared, url, title } */
const tabs = new Map();
const pages = new Map();
/** Tabs that an agent acts in right now, or did a moment ago. */
const acting = new Map();

let pageCode;
const lineTo = (tabId) => ({
  async attach() {
    try {
      await chrome.debugger.attach({ tabId }, '1.3');
    } catch (error) {
      const text = String(error?.message ?? error);
      if (/no tab/i.test(text)) throw new Told('That tab is closed.');
      if (/already attached/i.test(text)) throw new Told('Another program is working in that tab right now.');
      throw new Told('Chrome does not let extensions work on this page. Its own pages, the Chrome Web Store and some company pages are closed to them.');
    }
  },
  detach: () => chrome.debugger.detach({ tabId }).catch(() => {}),
  send: (method, params, sessionId) => chrome.debugger.sendCommand({ tabId, ...(sessionId && { sessionId }) }, method, params),
  code: async () => (pageCode ??= await (await fetch(chrome.runtime.getURL('src/page.js'))).text()),
});

const loaded = chrome.storage.session.get('tabs').then(({ tabs: kept = [] }) => {
  for (const [id, tab] of kept) if (!tabs.has(id)) tabs.set(id, tab);
});
const keep = () => void chrome.storage.session.set({ tabs: [...tabs] });

export const all = async () => {
  await loaded;
  return [...tabs].map(([id, tab]) => ({ id, ...tab }));
};
export async function get(id) {
  await loaded;
  return tabs.get(id);
}
export function page(id) {
  if (!pages.has(id)) pages.set(id, new PageSession(lineTo(id)));
  return pages.get(id);
}
export function note(id, facts) {
  const tab = tabs.get(id);
  if (!tab) return;
  Object.assign(tab, facts);
  keep();
}

async function intoGroup(tabId) {
  try {
    const { windowId } = await chrome.tabs.get(tabId);
    const [group] = await chrome.tabGroups.query({ windowId, title: GROUP.title });
    const groupId = await chrome.tabs.group({ tabIds: tabId, ...(group ? { groupId: group.id } : { createProperties: { windowId } }) });
    if (!group) await chrome.tabGroups.update(groupId, GROUP);
  } catch {
    // Small windows that pages open themselves have no groups.
  }
}

export async function add(tabId, facts) {
  await loaded;
  tabs.set(tabId, { session: '', shared: false, url: '', title: '', ...facts });
  keep();
  await intoGroup(tabId);
}

/** Opens a tab behind the one the person looks at. */
export async function open(session) {
  await loaded;
  const [window] = (await chrome.windows.getAll({ windowTypes: ['normal'] })).sort((a, b) => Number(b.focused) - Number(a.focused));
  const tab = window
    ? await chrome.tabs.create({ windowId: window.id, url: 'about:blank', active: false })
    : (await chrome.windows.create({ url: 'about:blank', focused: false })).tabs[0];
  await add(tab.id, { session });
  return tab.id;
}

/** Opens a link of an agent's tab next to it, also behind the one the person looks at. */
export async function openNext(from, url) {
  const { windowId, index } = await chrome.tabs.get(from);
  const tab = await chrome.tabs.create({ windowId, index: index + 1, url, active: false });
  await add(tab.id, { session: tabs.get(from)?.session ?? '' });
  acting.get(from)?.opened.push(tab.id);
}

export const close = (id) => chrome.tabs.remove(id);

export async function release(id) {
  const session = pages.get(id);
  pages.delete(id);
  acting.delete(id);
  tabs.delete(id);
  keep();
  await session?.detach();
}
export async function letGo() {
  await Promise.all([...pages.values()].map((session) => session.detach()));
}

/** While an agent acts in a tab, the tabs that opens belong to it too, and stay in the back. */
export async function during(id, work) {
  const { windowId } = await chrome.tabs.get(id);
  const [front] = await chrome.tabs.query({ windowId, active: true });
  const mine = { windowId, front: front?.id, opened: [], until: Infinity };
  acting.set(id, mine);
  const page = pages.get(id);
  if (page) page.windows = [];
  try {
    const result = await work();
    return { ...result, opened: mine.opened };
  } finally {
    mine.until = Date.now() + FOLLOW_MS;
  }
}

/**
 * The tab whose page opened this one. What Chrome calls the opener is often just the tab at the front,
 * and a tab that the person opens must never become one of ours. So the page has to have said that it
 * opens a tab, with the same address.
 */
async function openerOf(tab) {
  for (let i = 0; i < 10; i++) {
    const busy = [...acting.keys()].filter((id) => Date.now() < acting.get(id).until);
    if (!busy.length) return undefined;
    const waiting = busy.filter((id) => pages.get(id)?.windows.length);
    const address = waiting.length ? (await chrome.debugger.getTargets()).find((target) => target.tabId === tab.id)?.url || 'about:blank' : '';
    for (const id of waiting) {
      const { windows } = pages.get(id);
      const at = windows.findIndex((url) => (url || 'about:blank') === address);
      if (at < 0) continue;
      windows.splice(at, 1);
      return id;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export function listen(onTaken) {
  chrome.tabs.onCreated.addListener(async (tab) => {
    if (tabs.has(tab.id)) return;
    const opener = await openerOf(tab);
    const by = acting.get(opener);
    if (!by || tabs.has(tab.id)) return;
    by.opened.push(tab.id);
    if (tab.active && by.front && by.front !== opener && tab.windowId === by.windowId) {
      await chrome.tabs.update(by.front, { active: true }).catch(() => {});
    }
    await add(tab.id, { session: tabs.get(opener)?.session ?? '' });
  });
  chrome.tabs.onRemoved.addListener((id) => void release(id));
  chrome.tabs.onUpdated.addListener(async (id, change) => {
    // Dragging a tab out of the group takes it back from the agents.
    if (change.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE || !tabs.has(id)) return;
    await release(id);
  });
  chrome.debugger.onEvent.addListener((source, method, params) => pages.get(source.tabId)?.onEvent(source.sessionId, method, params));
  chrome.debugger.onDetach.addListener((source, reason) => {
    pages.get(source.tabId)?.reset();
    // The person pressed Cancel on the bar that Chrome shows while an agent works.
    if (reason === 'canceled_by_user') onTaken();
  });
}
