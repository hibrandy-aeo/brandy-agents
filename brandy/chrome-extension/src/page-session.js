// One tab that an agent works in, driven through chrome.debugger. The mouse and keyboard of the
// person are never used: Chrome gives the clicks and keys straight to that tab.
const WORLD = 'brandy';
const MAX_FRAMES = 12;
const IDLE_MS = 90_000;

export class DialogOpen extends Error {
  constructor(dialog) {
    super('A question is open on the page.');
    this.dialog = dialog;
  }
}
/** Something the agent can act on, said in plain words. */
export class Told extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let pageCode;
const getPageCode = async () => (pageCode ??= await (await fetch(chrome.runtime.getURL('src/page.js'))).text());

const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
};
export const KEY_NAMES = Object.keys(KEYS);

export class PageSession {
  constructor(tabId) {
    this.tabId = tabId;
    /** The highest number that a control in this tab ever had. */
    this.count = 0;
    this.queue = Promise.resolve();
    this.reset();
  }

  reset() {
    this.attached = false;
    this.loading = false;
    this.dialog = null;
    this.chooser = null;
    this.notes = [];
    /** Addresses that the page just opened in a tab or window of their own. */
    this.windows = [];
    /** Pages from other sites inside this one run apart. Their session, by the id of their frame. */
    this.apart = new Map();
    this.frameIds = [];
    this.waiting = new Set();
    clearTimeout(this.idle);
  }

  /** One thing at a time in each tab. */
  run(work) {
    const result = this.queue.then(async () => {
      clearTimeout(this.idle);
      try {
        await this.attach();
        await this.keepDrawing(true);
        return await work();
      } finally {
        void this.keepDrawing(false);
        this.idle = setTimeout(() => void this.detach(), IDLE_MS);
      }
    });
    this.queue = result.catch(() => {});
    return result;
  }

  async attach() {
    if (this.attached) return;
    try {
      await chrome.debugger.attach({ tabId: this.tabId }, '1.3');
    } catch (error) {
      const text = String(error?.message ?? error);
      if (/no tab/i.test(text)) throw new Told('That tab is closed.');
      if (/already attached/i.test(text)) throw new Told('Another program is working in that tab right now.');
      throw new Told('Chrome does not let extensions work on this page. Its own pages, the Chrome Web Store and some company pages are closed to them.');
    }
    this.attached = true;
    await this.prepare();
    await this.send('Page.setInterceptFileChooserDialog', { enabled: true });
    // The page behaves as if it is in front, while the person looks at something else.
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  async prepare(sessionId) {
    await this.send('Page.enable', {}, sessionId);
    await this.send('DOM.enable', {}, sessionId);
    await this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);
  }

  /**
   * Chrome draws a tab at the back only once a second. Then lists do not load more, windows do not open
   * and clicks land where things were before. While a film of a few dots is taken, it draws as usual.
   */
  async keepDrawing(on) {
    if (!this.attached || this.dialog) return;
    await (on ? this.send('Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 16, maxHeight: 16 }) : this.send('Page.stopScreencast')).catch(() => {});
  }

  async detach() {
    if (!this.attached) return;
    this.reset();
    await chrome.debugger.detach({ tabId: this.tabId }).catch(() => {});
  }

  send(method, params = {}, sessionId) {
    if (this.dialog && method !== 'Page.handleJavaScriptDialog') return Promise.reject(new DialogOpen(this.dialog));
    return new Promise((resolve, reject) => {
      this.waiting.add(reject);
      chrome.debugger
        .sendCommand({ tabId: this.tabId, ...(sessionId && { sessionId }) }, method, params)
        .then(resolve, reject)
        .finally(() => this.waiting.delete(reject));
    });
  }

  onEvent({ sessionId }, method, params) {
    switch (method) {
      case 'Target.attachedToTarget':
        if (params.targetInfo.type !== 'iframe') return;
        this.apart.set(params.targetInfo.targetId, { sessionId: params.sessionId, parent: sessionId });
        void this.prepare(params.sessionId).catch(() => {});
        return;
      case 'Target.detachedFromTarget':
        for (const [id, frame] of this.apart) if (frame.sessionId === params.sessionId) this.apart.delete(id);
        return;
      case 'Page.frameStartedLoading':
        if (params.frameId === this.top) this.loading = true;
        return;
      case 'Page.frameStoppedLoading':
        if (params.frameId === this.top) this.loading = false;
        return;
      case 'Page.screencastFrame':
        void this.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
        return;
      case 'Page.windowOpen':
        this.windows.push(params.url);
        return;
      case 'Page.fileChooserOpened':
        this.chooser = { ...params, sessionId };
        return;
      case 'Page.javascriptDialogOpening':
        this.onDialog(params, sessionId);
        return;
      case 'Page.javascriptDialogClosed':
        this.dialog = null;
    }
  }

  onDialog({ type, message }, sessionId) {
    if (type === 'alert' || type === 'beforeunload') {
      if (type === 'alert') this.notes.push(`The page said: "${message.slice(0, 500)}"`);
      void this.send('Page.handleJavaScriptDialog', { accept: true }, sessionId).catch(() => {});
      return;
    }
    this.dialog = { type, message: message.slice(0, 1000), sessionId };
    // Everything that runs now would wait for the answer.
    for (const reject of this.waiting) reject(new DialogOpen(this.dialog));
  }

  async answer(accept) {
    if (!this.dialog) throw new Told('No question is open on the page any more.');
    const { sessionId } = this.dialog;
    await this.send('Page.handleJavaScriptDialog', { accept }, sessionId);
    this.dialog = null;
  }

  // ---- Frames

  sessionOf = (frameId) => this.apart.get(frameId)?.sessionId;

  /** The frames of a session as a tree: { id, sessionId, children }. */
  async tree(sessionId) {
    const { frameTree } = await this.send('Page.getFrameTree', {}, sessionId);
    const shape = ({ frame, childFrames = [] }) => ({ id: frame.id, sessionId, children: childFrames.map(shape) });
    return shape(frameTree);
  }

  async context(frameId, sessionId) {
    const { executionContextId } = await this.send('Page.createIsolatedWorld', { frameId, worldName: WORLD }, sessionId);
    const ready = await this.evaluate('!!globalThis.__brandy', executionContextId, sessionId);
    if (!ready) {
      await this.evaluate(await getPageCode(), executionContextId, sessionId);
      await this.evaluate(`__brandy.countFrom(${this.count})`, executionContextId, sessionId);
    }
    return executionContextId;
  }

  async evaluate(expression, contextId, sessionId) {
    const { result, exceptionDetails } = await this.send(
      'Runtime.evaluate',
      { expression, contextId, returnByValue: true, awaitPromise: true, userGesture: false },
      sessionId
    );
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description?.split('\n')[0] ?? exceptionDetails.text);
    return result.value;
  }

  async call(frame, name, ...args) {
    const context = await this.context(frame.id, frame.sessionId);
    return this.evaluate(`__brandy.${name}(${args.map((arg) => JSON.stringify(arg) ?? 'undefined').join()})`, context, frame.sessionId);
  }

  async main() {
    const { id } = await this.tree();
    this.top = id;
    return { id };
  }

  /** "e12" is in the page itself, "f1e12" in the first page inside it. */
  async locate(ref) {
    const [, no, n] = /^(?:f(\d+))?e(\d+)$/.exec(String(ref).trim().replace(/^\[|\]$/g, '')) ?? [];
    if (!n) throw new Told(`"${ref}" is not a control. Use the short name in front of it, such as e12.`);
    if (!no) return { frame: await this.main(), n: Number(n) };
    const id = this.frameIds[Number(no) - 1];
    if (!id) throw new Error('GONE');
    const sessionId = this.sessionOf(id) ?? (await this.holderOf(id));
    return { frame: { id, sessionId }, n: Number(n) };
  }

  /** The session that holds a frame of the same site as the page around it. */
  async holderOf(frameId) {
    const has = (frame) => frame.id === frameId || frame.children.some(has);
    for (const sessionId of [undefined, ...[...this.apart.values()].map((frame) => frame.sessionId)]) {
      if (has(await this.tree(sessionId))) return sessionId;
    }
    throw new Error('GONE');
  }

  /** Where the inside of a frame starts, measured from the corner of what its session shows. */
  async corner({ id, sessionId }) {
    if (id === (await this.tree(sessionId)).id) return { x: 0, y: 0 };
    const { backendNodeId } = await this.send('DOM.getFrameOwner', { frameId: id }, sessionId);
    const { model } = await this.send('DOM.getBoxModel', { backendNodeId }, sessionId);
    const [x, y] = model.content;
    return { x, y };
  }

  async read(options) {
    let left = MAX_FRAMES;
    const readFrame = async (frame, depth) => {
      const context = await this.context(frame.id, frame.sessionId);
      let text = await this.evaluate(`__brandy.read(${JSON.stringify(options ?? {})})`, context, frame.sessionId);
      this.count = Math.max(this.count, await this.evaluate('__brandy.highest()', context, frame.sessionId));
      if (!text.includes('\u0001')) return text;
      const inside = new Map();
      const children = [
        ...frame.children,
        ...[...this.apart].filter(([, item]) => item.parent === frame.sessionId).map(([id]) => ({ id, apart: true })),
      ];
      for (const child of children) {
        if (depth >= 3 || left <= 0) break;
        try {
          const index = await this.frameIndex(child.id, context, frame.sessionId);
          if (index < 0) continue;
          left--;
          const full = child.apart ? await this.tree(this.sessionOf(child.id)) : child;
          if (!this.frameIds.includes(child.id)) this.frameIds.push(child.id);
          const no = this.frameIds.indexOf(child.id) + 1;
          inside.set(index, (await readFrame(full, depth + 1)).replace(/(^|\s)\[e(\d+) /g, `$1[f${no}e$2 `));
        } catch (error) {
          if (error instanceof DialogOpen) throw error;
        }
      }
      text = text.replace(/\u0001(\d+)\u0001\n?/g, (_, index) => {
        const part = inside.get(Number(index));
        return part ? `${part}\n` : '';
      });
      return text.trimEnd();
    };
    const top = await this.tree();
    this.top = top.id;
    return readFrame(top, 0);
  }

  /** Which of the iframes that the page code met is this frame in. */
  async frameIndex(frameId, executionContextId, sessionId) {
    const { backendNodeId } = await this.send('DOM.getFrameOwner', { frameId }, sessionId);
    const { object } = await this.send('DOM.resolveNode', { backendNodeId, executionContextId }, sessionId);
    const { result } = await this.send(
      'Runtime.callFunctionOn',
      { functionDeclaration: 'function () { return __brandy.frameIndex(this); }', objectId: object.objectId, returnByValue: true },
      sessionId
    );
    return result.value ?? -1;
  }

  // ---- Waiting

  async status() {
    return this.call(await this.main(), 'status');
  }

  /** Waits until the page is loaded and has stopped changing, but never for long. */
  async settle({ first = 350, most = 7000 } = {}) {
    const start = Date.now();
    await sleep(first);
    let status;
    for (;;) {
      const spent = Date.now() - start;
      try {
        status = await this.status();
        const loaded = status.ready === 'complete' && !this.loading;
        if (loaded && status.still > 450) return status;
        if (loaded && spent > Math.min(most, 4000)) return status;
        if (status.ready !== 'loading' && spent > most) return status;
      } catch (error) {
        if (error instanceof DialogOpen) throw error;
        if (!this.attached) throw new Told('The tab was closed.');
        // The page is just being replaced by the next one.
      }
      if (spent > most * 2) {
        if (status) return status;
        throw new Told('The page did not load in time.');
      }
      await sleep(150);
    }
  }

  // ---- Acting

  /** Straight to the session of the page: in a tab at the back, Chrome finds no page under a point of the tab. */
  async press(x, y, sessionId) {
    const at = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: 1, ...at }, sessionId);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }, sessionId);
  }

  /** Where to press, once the control has stopped moving. */
  async place({ frame, n }) {
    let place = await this.call(frame, 'point', n);
    for (let i = 0; i < 8; i++) {
      await sleep(50);
      const now = await this.call(frame, 'point', n);
      const still = now.x === place.x && now.y === place.y;
      place = now;
      if (still) break;
    }
    if (place.covered) {
      // Menus and bars that stick to the edge often slide away after a moment.
      await sleep(400);
      place = await this.call(frame, 'point', n);
    }
    if (place.hidden) throw new Told('That control is not visible now. Read the page again.');
    if (place.covered) throw new Told(`Something is on top of that control: "${place.covered}". Close it first.`);
    const corner = await this.corner(frame);
    return { x: place.x + corner.x, y: place.y + corner.y };
  }

  async click(target) {
    const { frame, n } = target;
    await this.call(frame, 'expectPress', n);
    for (let i = 0; i < 3; i++) {
      const { x, y } = await this.place(target);
      await this.press(x, y, frame.sessionId);
      if (await this.arrived(frame)) return;
      await sleep(150);
    }
    await this.call(frame, 'pressDirectly', n);
  }

  /** Whether the page got the click. A page that is gone or that asks something got it. */
  async arrived(frame) {
    try {
      return await this.call(frame, 'pressed');
    } catch (error) {
      if (error instanceof DialogOpen) throw error;
      return true;
    }
  }

  async key(name, modifiers = 0) {
    const key = KEYS[name];
    if (!key) throw new Told(`Only these keys work here: ${KEY_NAMES.join(', ')}.`);
    const event = { key: key.key ?? name, code: key.code, windowsVirtualKeyCode: key.keyCode, nativeVirtualKeyCode: key.keyCode, modifiers };
    await this.send('Input.dispatchKeyEvent', { type: key.text ? 'keyDown' : 'rawKeyDown', ...event, ...(key.text && { text: key.text, unmodifiedText: key.text }) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }

  async type(target, text) {
    const { frame, n } = target;
    const kind = await this.call(frame, 'put', n, text);
    if (kind.secret) throw new Told('That is for a password, a card number or a code. Only the user fills those in. Ask them to do it in this tab.');
    if (kind.fixed) throw new Told('That box can’t be changed now.');
    if (kind.choices) throw new Told(`"${text}" is not in that list. It has: ${kind.choices.join(', ')}.`);
    if (kind.format) throw new Told({ date: 'Write the date as 2027-01-31.', time: 'Write the time as 14:30.' }[kind.format] ?? `Write it the way a ${kind.format} box wants it.`);
    if (kind.notBox) throw new Told('That is not a box to type in. Click it instead.');
    if (kind.done) return;

    await this.click(target).catch((error) => {
      if (error instanceof DialogOpen) throw error;
    });
    // Some boxes are replaced by a real editor when they are pressed.
    if (!(await this.call(frame, 'selectAll', n))) throw new Told('That box did not open for typing. Read the page again and look for the box that is there now.');
    if (!text) return this.key('Backspace');
    if (!kind.rich) return this.send('Input.insertText', { text });
    // In a chat, Enter would send the text. Shift with Enter only starts a new line.
    for (const [index, line] of text.split(/\r?\n/).entries()) {
      if (index > 0) await this.key('Enter', 8);
      if (line) await this.send('Input.insertText', { text: line });
      else if (index === 0) await this.key('Backspace');
    }
  }

  async attachFile(target, file) {
    const { frame, n } = target;
    if (await this.call(frame, 'isFileBox', n)) return this.call(frame, 'attachTo', n, file);
    this.chooser = null;
    await this.click(target);
    for (let i = 0; i < 25 && !this.chooser; i++) await sleep(120);
    if (!this.chooser) throw new Told('That does not ask for a file. Look for the button that adds a picture or a file.');
    const { backendNodeId, sessionId, frameId } = this.chooser;
    this.chooser = null;
    if (!backendNodeId) throw new Told('This page has its own way of choosing files that does not work from here. Ask the user to add the file.');
    const executionContextId = await this.context(frameId, sessionId);
    const { object } = await this.send('DOM.resolveNode', { backendNodeId, executionContextId }, sessionId);
    await this.send(
      'Runtime.callFunctionOn',
      { functionDeclaration: 'function (file) { return __brandy.attach(this, file); }', objectId: object.objectId, arguments: [{ value: file }], returnByValue: true },
      sessionId
    );
  }

  async picture() {
    const { cssVisualViewport: view } = await this.send('Page.getLayoutMetrics');
    const scale = Math.min(1, 1280 / view.clientWidth);
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 72,
      ...(scale < 1 && { clip: { x: view.pageX, y: view.pageY, width: view.clientWidth, height: view.clientHeight, scale } }),
    });
    return data;
  }
}
