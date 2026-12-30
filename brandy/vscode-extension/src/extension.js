// Brandy Agents in VS Code. The agents work in the app, this shows their chat in the side bar.
const vscode = require('vscode');
const { randomBytes } = require('node:crypto');
const path = require('node:path');

const VIEW = 'brandy.chat';
const KEPT = 'brandy.lastChat';
const LONGEST_PART = 60_000;

const folderHere = async () => {
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(({ uri }) => uri.scheme === 'file');
  if (folders.length === 0) throw new Error('Open a folder first, so that the agents know where to work.');
  if (folders.length === 1) return folders[0].uri.fsPath;
  const active = vscode.window.activeTextEditor?.document.uri;
  const own = active && vscode.workspace.getWorkspaceFolder(active);
  if (own?.uri.scheme === 'file') return own.uri.fsPath;
  const picked = await vscode.window.showWorkspaceFolderPick({ placeHolder: 'In which folder should the agents work?' });
  return picked?.uri.fsPath ?? null;
};

class ChatView {
  chat = null;
  items = [];
  view = { state: 'idle', doing: '', checklist: null, asks: [], name: '', model: '' };
  parts = [];
  agent = '';
  brand = '';
  link = null;
  opening = null;
  page = null;

  constructor(context) {
    this.context = context;
  }

  // The page

  resolveWebviewView(view) {
    const { webview } = view;
    const media = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    this.page = view;
    webview.options = { enableScripts: true, localResourceRoots: [media] };
    webview.onDidReceiveMessage((message) => void this.hearPage(message));
    view.onDidDispose(() => (this.page = null));
    const nonce = randomBytes(16).toString('hex');
    const uri = (name) => webview.asWebviewUri(vscode.Uri.joinPath(media, name));
    webview.html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}' ${webview.cspSource}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${uri('chat.css')}">
</head>
<body><script type="module" nonce="${nonce}" src="${uri('chat.js')}"></script></body>
</html>`;
  }

  post(message) {
    void this.page?.webview.postMessage(message);
  }
  showAll() {
    this.post({ kind: 'chat', from: 0, items: this.items, view: this.view, open: !!this.chat });
    this.post({ kind: 'parts', parts: this.parts.map(({ label }) => label) });
    this.showPlace();
  }
  showPlace() {
    const { brand, project, model } = this.about ?? {};
    const place = [this.agent || 'Brandy', project || brand].filter(Boolean).join(' for ');
    this.post({ kind: 'place', place, model: this.view.model || model || '' });
  }
  say(text) {
    this.post({ kind: 'note', text });
  }

  async hearPage({ kind, ...message }) {
    const jobs = {
      ready: async () => {
        this.showAll();
        await this.look();
      },
      send: () => this.send(message.text),
      stop: () => this.link?.ask('stop', { chat: this.chat }),
      answer: () => this.ask('answer', { chat: this.chat, ask: message.ask, answer: message.answer }),
      reply: () => this.ask('reply', { chat: this.chat, ask: message.ask, reply: message.reply }),
      dropPart: () => {
        this.parts.splice(message.at, 1);
        this.showAll();
      },
      file: () => this.openFile(message.path),
      pick: () => ['agent', 'brand', 'model', 'access', 'chats'].includes(message.what) && this[`pick_${message.what}`](),
    };
    await this.safely(jobs[kind]);
  }
  async safely(job) {
    try {
      await job?.();
    } catch (error) {
      if (this.page) this.say(error.message);
      else void vscode.window.showWarningMessage(`Brandy Agents: ${error.message}`);
    }
  }

  // The app

  /** Shows the last chat again, but only if the app is open anyway. */
  async look() {
    const link = await this.connect(false).catch(() => null);
    if (!link) return;
    await this.meet();
    const kept = this.context.workspaceState.get(KEPT);
    if (!this.chat && kept) await this.openChat(kept).catch(() => this.fresh(null));
  }
  async meet() {
    const dir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
    this.about = await this.ask('hello', { dir, brand: this.brand });
    this.showPlace();
  }

  connect(mayStart = true) {
    if (this.link && !this.link.closed) return Promise.resolve(this.link);
    // One that only looks must not stop another one from starting the app.
    if (this.opening && (this.opening.mayStart || !mayStart)) return this.opening.link;
    const link = this.open(mayStart).finally(() => {
      if (this.opening?.link === link) this.opening = null;
    });
    this.opening = { mayStart, link };
    return link;
  }
  async open(mayStart) {
    const { openLink } = await import('./link.mjs');
    const onStarting = () => this.post({ kind: 'busy', text: 'Opening Brandy Agents' });
    const link = await openLink({ who: 'vscode', mayStart, onStarting });
    if (this.link && !this.link.closed) {
      link.close();
      return this.link;
    }
    this.link = link;
    link.onEvent = (event) => this.hear(event);
    link.onClose = () => {
      if (this.link !== link) return;
      this.link = null;
      this.lost = true;
      this.view = { ...this.view, state: 'idle', asks: [] };
      this.showAll();
      if (this.chat) this.say('Brandy Agents was closed. Your next message starts it again.');
    };
    return link;
  }
  async ask(action, args) {
    return (await this.connect()).ask(action, args);
  }

  hear(event) {
    if (event.event === 'locked') return this.say('Brandy Agents was locked. Unlock it in the app.');
    // The app has to let go of its files for an update, so this waits for the next message.
    if (event.event === 'quit') return this.link?.close();
    if (event.event === 'again') {
      return void (this.chat && this.safely(() => this.ask('open', { chat: this.chat })));
    }
    if (event.event !== 'chat') return;
    if (this.early) this.early.push(event);
    if (event.chat !== this.chat) return;
    const { from, items, ...view } = event;
    const waited = this.view.asks.length;
    const worked = this.view.state !== 'idle';
    this.items = [...this.items.slice(0, from), ...items];
    this.view = view;
    this.post({ kind: 'chat', from, items, view, open: true });
    this.showPlace();
    if (worked && view.state === 'idle' && this.items.at(-1)?.kind === 'user') {
      this.say('No answer came. Open the chat in the app to see why.');
    }
    if (this.page) this.page.badge = view.asks.length > 0 ? { value: view.asks.length, tooltip: 'An agent needs your OK' } : undefined;
    if (view.asks.length > waited && !this.page?.visible) {
      void vscode.window
        .showInformationMessage(`${view.asks.at(-1).title}.`, 'Show')
        .then((show) => show && this.focus());
    }
  }

  fresh(chat) {
    if (this.chat && this.chat !== chat) this.link?.ask('unwatch', { chat: this.chat }).catch(() => {});
    this.chat = chat;
    this.items = [];
    this.view = { state: 'idle', doing: '', checklist: null, asks: [], name: '', model: '' };
    void this.context.workspaceState.update(KEPT, chat ?? undefined);
    this.showAll();
  }
  async openChat(chat) {
    this.fresh(chat);
    this.lost = false;
    await this.ask('open', { chat });
  }

  async send(text) {
    if (this.sending) return;
    const before = this.parts;
    const whole = [text, ...before.map(({ body }) => body)].filter(Boolean).join('\n\n');
    if (!whole.trim()) return;
    this.sending = true;
    try {
      const dir = this.chat ? '' : await folderHere();
      if (dir === null) return;
      this.post({ kind: 'busy', text: 'Starting' });
      await this.connect();
      if (this.chat) {
        if (this.lost) await this.ask('open', { chat: this.chat });
        this.lost = false;
        await this.ask('say', { chat: this.chat, text: whole });
      } else {
        // The first news of the chat can arrive before the answer that names it.
        this.early = [];
        const { chat } = await this.ask('start', { dir, brand: this.brand, agent: this.agent, text: whole });
        const { early } = this;
        this.early = null;
        this.fresh(chat);
        early.forEach((event) => this.hear(event));
      }
      this.parts = [];
      this.post({ kind: 'sent' });
      this.post({ kind: 'parts', parts: [] });
      if (!this.about) void this.meet().catch(() => {});
    } finally {
      this.early = null;
      this.sending = false;
      this.post({ kind: 'busy', text: '' });
    }
  }

  // What the user adds

  focus() {
    return vscode.commands.executeCommand(`${VIEW}.focus`);
  }
  async add(part) {
    if (!this.parts.some(({ label }) => label === part.label)) this.parts.push(part);
    await this.focus();
    this.showAll();
  }
  async addSelection() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.scheme !== 'file') return;
    const { document, selection } = editor;
    if (selection.isEmpty) return this.addFile(document.uri);
    const name = vscode.workspace.asRelativePath(document.uri);
    const text = document.getText(selection);
    if (text.length > LONGEST_PART) throw new Error('This is too much text for one message. Add the whole file instead.');
    const [from, to] = [selection.start.line + 1, selection.end.line + (selection.end.character === 0 ? 0 : 1)];
    const lines = from >= to ? `line ${from}` : `lines ${from} to ${to}`;
    const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([marks]) => marks.length + 1)));
    await this.add({
      label: `${path.basename(name)}, ${lines}`,
      body: `From ${name}, ${lines}${document.isDirty ? ' (not saved yet)' : ''}:\n${fence}${document.languageId}\n${text}\n${fence}`,
    });
  }
  async addFile(uri) {
    if (!uri || uri.scheme !== 'file') return;
    const name = vscode.workspace.asRelativePath(uri);
    await this.add({ label: path.basename(name), body: `Look at this one: ${name}` });
  }
  async openFile(file) {
    if (!this.items.some((item) => item.kind === 'file' && item.path === file)) return;
    const uri = vscode.Uri.file(file);
    await vscode.commands.executeCommand('vscode.open', uri);
  }

  // Lists to pick from

  async pick_agent() {
    if (!this.about) await this.meet();
    const options = [{ label: 'Brandy', description: 'All-rounder', value: '' }, ...this.about.agents.map(({ name, about }) => ({ label: name, description: about, value: name }))];
    const picked = await vscode.window.showQuickPick(options, { placeHolder: 'Which agent for the next chat?' });
    if (!picked) return;
    this.agent = picked.value;
    this.fresh(null);
  }
  async pick_brand() {
    await this.meet();
    if (this.about.brands.length === 0) throw new Error('There is no brand yet. Set one up in the app.');
    const picked = await vscode.window.showQuickPick(this.about.brands, { placeHolder: 'Which brand for the next chat?' });
    if (!picked) return;
    this.brand = picked;
    await this.meet();
    this.fresh(null);
  }
  needsChat() {
    if (!this.chat) throw new Error('Start the chat first. New chats begin as you set it in the app.');
  }
  async pick_model() {
    this.needsChat();
    const options = this.ask('models', {}).then((groups) =>
      groups.flatMap(({ name, models }) => [
        { label: name, kind: vscode.QuickPickItemKind.Separator },
        ...models.map((model) => ({ label: model.label, description: model.about, model })),
      ])
    );
    const picked = await vscode.window.showQuickPick(options, { placeHolder: 'Which model for this chat?' });
    if (picked) await this.ask('model', { chat: this.chat, provider: picked.model.provider, model: picked.model.model });
  }
  async pick_access() {
    this.needsChat();
    if (!this.about) await this.meet();
    const options = this.about.access.map(({ id, label, description }) => ({ label, detail: description, id }));
    const picked = await vscode.window.showQuickPick(options, { placeHolder: 'How often should agents ask in this chat?' });
    if (picked) await this.ask('access', { chat: this.chat, level: picked.id });
  }
  async pick_chats() {
    const here = (vscode.workspace.workspaceFolders ?? []).map(({ uri }) => uri.fsPath.toLowerCase());
    const chats = await this.ask('chats', {});
    const isHere = ({ dir }) => here.includes(String(dir).toLowerCase());
    const row = ({ id, name, agent, brand, at }) => ({
      label: name || 'Chat',
      description: [agent, brand].filter(Boolean).join(', '),
      detail: new Date(at).toLocaleString(),
      id,
    });
    const part = (label, list) => (list.length > 0 ? [{ label, kind: vscode.QuickPickItemKind.Separator }, ...list.map(row)] : []);
    const picked = await vscode.window.showQuickPick(
      [...part('This folder', chats.filter(isHere)), ...part('Other chats', chats.filter((chat) => !isHere(chat)))],
      { placeHolder: chats.length > 0 ? 'Which chat?' : 'There are no chats yet', matchOnDescription: true }
    );
    if (!picked) return;
    await this.focus();
    await this.openChat(picked.id);
  }
}

exports.activate = (context) => {
  const view = new ChatView(context);
  const on = (command, job) =>
    context.subscriptions.push(vscode.commands.registerCommand(`brandy.${command}`, (...args) => view.safely(() => job(...args))));
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW, view, { webviewOptions: { retainContextWhenHidden: true } }),
    { dispose: () => view.link?.close() }
  );
  on('focus', () => view.focus());
  on('newChat', async () => {
    view.fresh(null);
    await view.focus();
  });
  on('chats', () => view.pick_chats());
  on('showInApp', () => {
    view.needsChat();
    return view.ask('show', { chat: view.chat });
  });
  on('addSelection', () => view.addSelection());
  on('addFile', (uri) => view.addFile(uri));
  for (const what of ['agent', 'brand', 'model', 'access']) on(what, () => view[`pick_${what}`]());
  return { view };
};
