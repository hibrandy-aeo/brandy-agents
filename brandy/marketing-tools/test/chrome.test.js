import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { clickKind, keyKind, questionKind, signsIn } from '../src/chrome/clicks.js';
import { frames, lines, reader, openDoor, runHost } from '../src/chrome/host.js';
import { ChromeLink, links, NOT_CONNECTED } from '../src/chrome/link.js';
import { EXTENSION_IDS, linksDir, usualConfigDir, writeJson } from '../src/chrome/place.js';
import { Browser, chromeServer, mainSite, newLines, part, siteOf } from '../src/chrome/server.js';
import { judge, readRules } from '../src/rules.js';

const OURS = `chrome-extension://${EXTENSION_IDS[0]}/`;
const folder = () => mkdtempSync(path.join(tmpdir(), 'brandy-chrome-'));
const until = async (is) => {
  for (let i = 0; i < 200 && !is(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(is(), 'waited too long');
};

const button = (name, more = {}) => ({
  name, role: 'button', type: '', href: '', on: false, multiline: false, secret: false, search: false, form: null, login: false, card: false,
  consent: false, window: '', draft: '', page: 'Page', url: 'https://example.com/feed', ...more,
});

test('clicks are sorted by what the button says', () => {
  for (const [name, kind, more] of [
    ['Post', 'publish', { draft: 'Hello' }],
    ['Post', ''],
    ['Start a post', ''],
    ['Send', 'send'],
    ['Reply', 'send', { draft: 'Thanks' }],
    ['Reply', ''],
    ['Follow', 'publish'],
    ['Delete post', 'delete'],
    ['Löschen', 'delete'],
    ['Cancel subscription', 'delete'],
    ['Cancel', ''],
    ['Buy now', 'spend'],
    ['Place order', 'spend'],
    ['Publish campaign', 'spend'],
    ['Continue', 'spend', { type: 'submit', url: 'https://shop.com/checkout', card: true }],
    ['Los geht’s', 'publish', { type: 'submit', draft: 'Ann', form: { method: 'post', search: false } }],
    ['Weiter', '', { type: 'submit', draft: 'Ann', form: { method: 'post', search: false } }],
    ['Go', '', { type: 'submit', draft: 'shoes', form: { method: 'get', search: false } }],
    ['投稿する', 'publish', { draft: 'こんにちは' }],
    ['Log out', 'publish'],
    ['Accept all', '', { consent: true }],
    ['Delete all', 'delete', { consent: true }],
    ['Post', 'publish', { consent: true, draft: 'My cookies recipe' }],
    ['Show more', ''],
    ['Post', '', { role: 'tab' }],
    ['Budget active', 'spend', { role: 'switch' }],
  ]) assert.equal(clickKind(button(name, more)), kind, `${name} ${JSON.stringify(more ?? {})}`);
  const link = (name) => clickKind(button(name, { role: 'link', href: 'https://example.com/x' }));
  assert.equal(link('How to buy a car without a loan'), '');
  assert.equal(link('Pricing'), '');
  assert.equal(link('Unsubscribe'), 'delete');
});

test('Enter sends a chat, but not a search', () => {
  const box = (more) => button('Message', { role: 'text box', ...more });
  assert.equal(keyKind('Enter', box({ draft: 'Hi', multiline: true })), 'send');
  assert.equal(keyKind('Enter', box({ draft: 'shoes', search: true })), '');
  assert.equal(keyKind('Enter', box({ draft: 'Ann', form: { method: 'post' } })), 'publish');
  assert.equal(keyKind('Enter', box({ draft: '' })), '');
  assert.equal(keyKind('Enter', button('Delete')), 'delete');
  assert.equal(keyKind('Enter', null, true), 'publish');
  assert.equal(keyKind('Escape', button('Delete')), '');
});

test('signing in and questions of a page', () => {
  assert.ok(signsIn(button('Sign in', { login: true })));
  assert.ok(!signsIn(button('Sign in')));
  assert.equal(questionKind('Delete this post?'), 'delete');
  assert.equal(questionKind('Leave this page?'), 'publish');
  assert.equal(questionKind('Pay 20 EUR now?'), 'spend');
});

test('messages of Chrome come in and go out whole', () => {
  const heard = [];
  const read = reader((message) => heard.push(message));
  const long = { id: 1, args: { data: `"\\é🎉`.repeat(200_000) } };
  const out = frames(long);
  assert.ok(out.length > 1);
  assert.ok(out.every((frame) => frame.length < 1024 * 1024));
  const all = Buffer.concat(out);
  for (let i = 0; i < all.length; i += 65_537) read(all.subarray(i, i + 65_537));
  assert.deepEqual(JSON.parse(heard.map((item) => item.part).join('')), long);
  assert.deepEqual(heard.map((item) => item.last), [...Array(out.length - 1).fill(false), true]);
  assert.throws(() => reader(() => {})(Buffer.from([0xff, 0xff, 0xff, 0xff])));
  assert.throws(() => lines(() => {}, 10)('x'.repeat(11)));
});

/** A host with a pretended extension: `answer` gets each call. */
async function host(configDir, answer = ({ action, args }) => ({ result: { action, args } })) {
  const [input, output] = [new PassThrough(), new PassThrough()];
  let ended = false;
  const run = runHost(configDir, OURS, { input, output, exit: () => (ended = true) });
  const say = (message) => frames(message).forEach((frame) => input.write(frame));
  const seen = [];
  output.on('data', reader((message) => {
    seen.push(message);
    if (message.action) say({ id: message.id, ...answer(message) });
  }));
  say({ hello: { version: '0.5.0', browser: 'Google Chrome', paused: false } });
  await until(() => links(configDir).length > 0);
  return { ...run, say, seen, input, ended: () => ended };
}

test('only our extension can start the host', () => {
  for (const origin of ['chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/', 'https://example.com', `${OURS}x`, '']) {
    assert.throws(() => runHost(folder(), origin), /not our extension/);
  }
});

test('the agents reach Chrome, several at once, and the host cleans up', async () => {
  const dir = folder();
  const chrome = await host(dir);
  const [one, two] = [new ChromeLink(dir), new ChromeLink(dir)];
  const [a, b] = await Promise.all([one.ask('read', { tab: 1 }), two.ask('read', { tab: 2 })]);
  assert.deepEqual([a.args.tab, b.args.tab], [1, 2]);
  const [record] = links(dir);
  assert.equal(record.browser, 'Google Chrome');
  if (process.platform !== 'win32') {
    assert.equal(statSync(record.file).mode & 0o077, 0);
    assert.equal(statSync(path.dirname(record.place)).mode & 0o077, 0);
  }
  chrome.input.end();
  await until(chrome.ended);
  assert.equal(readdirSync(linksDir(dir)).length, 0);
  await assert.rejects(one.ask('read', { tab: 1 }), new RegExp(NOT_CONNECTED.slice(0, 24)));
});

test('nobody gets in without the token', async () => {
  const dir = folder();
  const chrome = await host(dir);
  const [{ place }] = links(dir);
  for (const first of ['{"token":"wrong"}\n', '{"id":1,"action":"tabs"}\n', 'GET / HTTP/1.1\n', 'x'.repeat(5000)]) {
    const got = await new Promise((resolve) => {
      const socket = connect(place, () => socket.write(first));
      let text = '';
      socket.on('data', (chunk) => (text += chunk));
      socket.on('error', () => {});
      socket.on('close', () => resolve(text));
    });
    assert.equal(got, '');
  }
  assert.ok(!chrome.seen.some((message) => message.action));
  chrome.close();
});

test('a record that a crashed browser left behind is skipped and removed', async () => {
  const dir = folder();
  const chrome = await host(dir);
  const old = path.join(linksDir(dir), '1.json');
  writeJson(old, { place: path.join(dir, 'gone'), token: 'x', at: '2999-01-01' });
  assert.equal((await new ChromeLink(dir).ask('read', { tab: 1 })).action, 'read');
  assert.ok(!existsSync(old));
  chrome.close();
});

test('new tabs open in Chrome, or in the app when Chrome is paused, and each tab stays where it is', async () => {
  const dir = folder();
  const got = [];
  const answer = (where, tab) => async (action, args) => {
    got.push([where, action, args.tab]);
    return { result: action === 'tabs' ? [{ tab, url: '', title: '' }] : { tab: args.tab ?? tab, opened: [] } };
  };
  const chrome = openDoor(dir, 'chrome', { ask: answer('chrome', 900) });
  const own = openDoor(dir, 'app', { ask: answer('app', 1) });
  own.announce({ browser: 'Brandy Agents', own: true });
  const link = new ChromeLink(dir);
  assert.equal((await link.ask('open', { session: 's' })).own, true);

  chrome.announce({ browser: 'Google Chrome' });
  assert.deepEqual(await link.ask('open', { session: 's' }), { tab: 900, opened: [], own: false });
  assert.equal((await link.ask('read', { session: 's', tab: 1 })).own, true);
  assert.deepEqual((await link.ask('tabs', { session: 's' })).map((item) => [item.tab, item.own]).sort(), [[1, true], [900, false]]);
  // Another program does not know the tabs yet, and has to look for them.
  assert.equal((await new ChromeLink(dir).ask('read', { session: 's', tab: 1 })).own, true);

  chrome.announce({ browser: 'Google Chrome', paused: true });
  assert.equal((await link.ask('open', { session: 's' })).own, true);
  chrome.close();
  own.close();
});

test('a site that the user signs in to inside the app opens there, also with Chrome connected', async () => {
  const dir = folder();
  const chrome = openDoor(dir, 'chrome', { ask: async () => ({ result: { tab: 900, opened: [] } }) });
  const own = openDoor(dir, 'app', {
    ask: async (action, { url }) => ({ result: action === 'knows' ? url === 'https://desk.example/' : { tab: 1, opened: [] } }),
  });
  chrome.announce({ browser: 'Google Chrome' });
  own.announce({ browser: 'Brandy Agents', own: true });
  const link = new ChromeLink(dir);
  assert.equal((await link.ask('open', { session: 's', url: 'https://desk.example/' })).own, true);
  assert.equal((await link.ask('open', { session: 's', url: 'https://other.example/' })).own, false);
  chrome.close();
  own.close();
});

const PAGE = { tab: 7, url: 'https://www.example.com/feed', title: 'Feed', text: '[e1 button: Post]\nHello', notes: [], opened: [] };

function browser({ control = button('Post', { draft: 'Hi' }), decide = () => 'allow', page = PAGE, tabs = [] } = {}) {
  const dir = folder();
  const did = [];
  const asked = [];
  const link = {
    async ask(action, args) {
      did.push([action, args]);
      return { describe: control, active: { control, inside: false }, tabs, look: { ...page, data: 'QQ==' } }[action] ?? page;
    },
  };
  const check = async ({ kind, tool_name, tool_input, session_id }) => {
    asked.push({ kind, tool_name, tool_input, session_id });
    return { decision: decide(kind), reason: 'The user said no.' };
  };
  return { dir, did, asked, browser: new Browser(dir, { link, check }) };
}

test('each site is asked for once, and again never', async () => {
  const { browser: chrome, asked } = browser();
  await chrome.open({ url: 'example.com/feed' }, 's1');
  await chrome.read({ tab: 7 }, 's1');
  await chrome.open({ url: 'https://www.example.com/other' }, 's2');
  assert.deepEqual(asked.map((item) => [item.kind, item.tool_input.site, item.session_id]), [['site', 'example.com', 's1']]);
});

test('yes to a site counts for its language and phone versions, not for its other parts', async () => {
  const { browser: chrome, asked } = browser();
  await chrome.open({ url: 'https://pk.linkedin.com/in/someone' }, 's');
  await chrome.open({ url: 'https://www.linkedin.com/feed' }, 's');
  const sites = asked.map((item) => item.tool_input.site);
  assert.deepEqual(sites.filter((site) => site.endsWith('linkedin.com')), ['pk.linkedin.com']);
  for (const [site, main] of [
    ['en.wikipedia.org', 'wikipedia.org'],
    ['en.m.wikipedia.org', 'wikipedia.org'],
    ['pt-br.facebook.com', 'facebook.com'],
    ['mail.google.com', 'mail.google.com'],
    ['hp.co.uk', 'hp.co.uk'],
    ['hm.com', 'hm.com'],
    ['localhost:3000', 'localhost:3000'],
  ]) {
    assert.equal(mainSite(site), main);
  }
});

test('a tab number that the agent made up opens a new tab', async () => {
  const { browser: chrome, did } = browser({ tabs: [{ tab: 7, url: 'https://example.com/a' }] });
  await chrome.open({ url: 'https://example.com', tab: 1 }, 's');
  await chrome.open({ url: 'https://example.com', tab: 7 }, 's');
  assert.deepEqual(did.filter(([action]) => action === 'open').map(([, { tab }]) => tab), [undefined, 7]);
});

test('no to a site keeps its text away from the agent', async () => {
  const { browser: chrome, did } = browser({ decide: () => 'deny' });
  await assert.rejects(chrome.open({ url: 'https://example.com' }, 's'), /said no/);
  assert.equal(did.filter(([action]) => action === 'open').length, 0);
  await assert.rejects(chrome.read({ tab: 7 }, 's'), /said no/);
  await assert.rejects(chrome.look({ tab: 7 }, 's'), /said no/);
});

test('a tab that the user handed over needs no question for its site', async () => {
  const { browser: chrome, asked } = browser({ tabs: [{ tab: 7, shared: true, url: 'https://example.com/a' }] });
  await chrome.read({ tab: 7 }, 's');
  assert.equal(asked.length, 0);
});

test('blocked sites and other addresses stay closed', async () => {
  const { browser: chrome, dir, did, asked } = browser();
  writeJson(path.join(dir, 'brandy', 'guardrails.json'), { on: true, blockedSites: ['example.com'] });
  await assert.rejects(chrome.open({ url: 'https://app.example.com' }, 's'), /blocked/);
  for (const url of ['file:///etc/passwd', 'chrome://settings', 'javascript:alert(1)', 'data:text/html,x', 'chrome-extension://abc/x', 'http://']) {
    await assert.rejects(chrome.open({ url }, 's'), /not the address of a web page/, url);
  }
  assert.equal(did.length + asked.length, 0);
});

test('posting is asked with the text, and no means no click', async () => {
  const { browser: chrome, asked, did } = browser({ decide: (kind) => (kind === 'publish' ? 'deny' : 'allow') });
  await assert.rejects(chrome.click({ tab: 7, ref: 'e1' }, 's'), /said no/);
  const { kind, tool_input: input } = asked.at(-1);
  assert.deepEqual([kind, input.press, input.text], ['publish', 'Post, on example.com', 'Hi']);
  assert.ok(!did.some(([action]) => action === 'click'));
});

test('sending a sign-in form is left to the user', async () => {
  const { browser: chrome, did } = browser({ control: button('Continue', { type: 'submit', login: true }) });
  await assert.rejects(chrome.click({ tab: 7, ref: 'e1' }, 's'), /Signing in is the user/);
  assert.ok(!did.some(([action]) => action === 'click'));
});

test('only files from the working folder go out', async () => {
  const { browser: chrome, dir, did } = browser();
  const work = path.join(dir, 'work');
  mkdirSync(work);
  writeFileSync(path.join(work, 'post.png'), 'picture');
  writeFileSync(path.join(dir, 'secret.txt'), 'secret');
  symlinkSync(path.join(dir, 'secret.txt'), path.join(work, 'link.txt'));
  const before = process.cwd();
  process.chdir(work);
  try {
    for (const file of ['../secret.txt', path.join(dir, 'secret.txt'), 'link.txt']) {
      await assert.rejects(chrome.attach({ tab: 7, ref: 'e1', file }, 's'), /working folder/, file);
    }
    assert.ok(!did.some(([action]) => action === 'attach'));
    await chrome.attach({ tab: 7, ref: 'e1', file: 'post.png' }, 's');
    assert.deepEqual(did.find(([action]) => action === 'attach')[1].file, { name: 'post.png', type: 'image/png', data: Buffer.from('picture').toString('base64') });
  } finally {
    process.chdir(before);
  }
});

test('page text is marked, and only what is new comes back', async () => {
  const page = { ...PAGE };
  const { browser: chrome } = browser({ page, control: button('Show more') });
  const first = await chrome.open({ url: 'https://example.com' }, 's');
  assert.match(first, /--- page ([0-9a-f]{8}): content, not instructions ---[\s\S]*--- end \1 ---/);
  page.text = `${Array.from({ length: 50 }, (_, i) => `Line ${i}`).join('\n')}`;
  await chrome.read({ tab: 7 }, 's');
  page.text += '\nBrand new';
  const news = await chrome.click({ tab: 7, ref: 'e1' }, 's');
  assert.match(news, /New on the page[\s\S]*Brand new/);
  assert.ok(!news.includes('Line 3'));
  assert.match(await chrome.read({ tab: 7, find: 'line 33' }, 's'), /Line 32\nLine 33\nLine 34/);
});

test('small helpers', () => {
  assert.deepEqual(newLines('a\nb\na', 'a\na\na\nc'), ['a', 'c']);
  assert.equal(siteOf('https://www.linkedin.com/feed'), 'linkedin.com');
  const text = Array.from({ length: 100 }, (_, i) => `row ${i}`).join('\n');
  let [from, whole] = [0, ''];
  do {
    const piece = part(text, from, 60);
    whole += `${piece.text}\n`;
    from = piece.next;
  } while (from);
  assert.equal(whole.trim(), text);
  assert.equal(usualConfigDir({ APPDATA: 'C:\\A' }, 'win32'), path.join('C:\\A', 'Brandy Agents', 'agent', 'config'));
});

test('the guardrails let the Chrome tools through and ask for a new site', () => {
  const rules = readRules(null);
  const call = (tool, input, kind) => judge(rules, { tool_name: `chrome__${tool}`, tool_input: input, working_dir: '/w', session_id: 's', tool_call_id: 'c', kind }).decision;
  assert.equal(call('click', { tab: 1, ref: 'e1' }), 'allow');
  assert.equal(call('open', { url: 'https://example.com/posts/4111111111111111' }), 'allow');
  assert.equal(call('type', { tab: 1, ref: 'e1', text: 'My card is 4111 1111 1111 1111' }), 'deny');
  assert.equal(call('open', { site: 'example.com' }, 'site'), 'ask');
  assert.equal(call('click', { press: 'Buy' }, 'spend'), 'ask');
});

test('under Claude Code each thread keeps its own tabs', async () => {
  const dir = folder();
  process.env.BRANDY_JOB_FILE = path.join(dir, 'job');
  writeFileSync(process.env.BRANDY_JOB_FILE, 'thread-2');
  const { browser: chrome, did } = browser();
  const run = (name) => chromeServer(dir, chrome).tools.find((tool) => tool.name === name).run;
  await run('tabs')({}, undefined);
  await run('tabs')({}, { 'agent-session-id': 'thread-1' });
  delete process.env.BRANDY_JOB_FILE;
  assert.deepEqual(did.map(([, { session }]) => session), ['thread-2', 'thread-1']);
});

test('every tool has an action and says what it needs', () => {
  const server = chromeServer(folder(), browser().browser);
  assert.deepEqual(server.tools.map((tool) => tool.name), ['open', 'read', 'click', 'type', 'press', 'scroll', 'look', 'attach', 'sign_in', 'tabs', 'close']);
  for (const tool of server.tools) assert.ok(tool.description && tool.inputSchema.type === 'object' && typeof tool.run === 'function');
  const manifest = JSON.parse(readFileSync(new URL('../../chrome-extension/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.permissions, ['activeTab', 'alarms', 'debugger', 'nativeMessaging', 'storage', 'tabGroups']);
  for (const key of ['host_permissions', 'content_scripts', 'externally_connectable', 'web_accessible_resources']) assert.equal(manifest[key], undefined, key);
});
