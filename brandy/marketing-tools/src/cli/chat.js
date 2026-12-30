// A chat with the agents of the app, in the terminal.
import path from 'node:path';
import { Editor, readKeys } from './keys.js';
import { ChatLog, checklistLines } from './log.js';
import { Screen } from './screen.js';
import { bold, clean, cut, dim, oneLine, orange, purple, split, widthOf, widthOfOne, wrap } from './text.js';

const SPIN = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
const SPIN_MS = 120;
const LONG_AGO = 12;
const TWICE_MS = 1500;

const COMMANDS = [
  ['/new', 'Start a new chat'],
  ['/chats', 'Go on with an earlier chat'],
  ['/model', 'Change the AI model of this chat'],
  ['/agent', 'Pick the agent for a new chat'],
  ['/brand', 'Pick the brand for a new chat'],
  ['/access', 'How often agents ask you first'],
  ['/open', 'Open this chat in the app'],
  ['/stop', 'Stop the agent'],
  ['/help', 'Show this list'],
  ['/exit', 'Leave. A running agent goes on in the app'],
];

export function ago(at, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export const sameFolder = (one, other) => {
  const plain = (dir) => path.resolve(dir).toLowerCase();
  return !!one && !!other && plain(one) === plain(other);
};

export class Chat {
  chat = null;
  view = { state: 'idle', doing: '', checklist: null, asks: [], name: '', model: '' };
  sent = [];
  answered = new Set();
  picker = null;
  above = [];
  lastDrawn = [];
  spin = 0;
  since = 0;
  quitAt = 0;
  typed = 0;
  link = null;
  over = null;

  /** `connect` opens the line to the app, `dir` is the folder that the agents work in. */
  constructor({ connect, dir, brand = '', agent = '', input = process.stdin, output = process.stdout }) {
    Object.assign(this, { connect, dir, brand, agent, input });
    this.screen = new Screen(output);
    this.output = output;
    this.log = new ChatLog(this.screen.width);
    this.editor = new Editor(split);
  }

  // The screen

  say(...lines) {
    this.above.push(...lines);
    this.paint();
  }
  /** What went wrong. That the app was closed is told once, where the line ends. */
  fail({ code, message }) {
    if (code !== 'gone') this.note(message);
  }
  note(text) {
    this.say(...wrap(`  ${orange('!')} ${oneLine(text)}`, this.screen.width, '    '));
  }

  paint() {
    if (this.over === 'left' || !this.reading) return;
    const { width } = this.screen;
    const idle = this.view.state === 'idle';
    const above = [...this.above.splice(0), ...this.log.ready(idle)];
    const below = [...this.log.unfinished()];
    for (const text of this.sent) {
      below.push('', ...wrap(`${dim('›')} ${dim(cut(oneLine(text), width * 2))}`, width, '  '));
    }
    if (this.view.checklist && !idle) below.push('', ...checklistLines(this.view.checklist, width));
    if (this.starting || !idle || this.sent.length > 0) {
      const seconds = Math.floor((Date.now() - this.since) / 1000);
      const doing = this.starting || oneLine(this.view.doing) || 'Thinking';
      if (this.view.state !== 'waiting') {
        below.push('', cut(`${SPIN[this.spin]} ${doing}…`, width - 24) + dim(`  ${seconds} s, Esc stops`));
        below[below.length - 1] = below.at(-1).replace(SPIN[this.spin], purple(SPIN[this.spin]));
      }
    }
    below.push('');
    const at = this.picker ? this.drawPicker(below, width) : this.drawEditor(below, width);
    this.lastDrawn = below;
    this.screen.draw(above, below, at);
  }

  drawEditor(below, width) {
    below.push(dim('─'.repeat(width)));
    const { letters, at } = this.editor;
    const room = width - 2;
    const rows = [''];
    let column = 0;
    let cursor = { row: 0, column: 0 };
    letters.forEach((letter, index) => {
      if (index === at) cursor = { row: rows.length - 1, column };
      const wide = widthOfOne(letter);
      if (letter === '\n' || column + wide > room) {
        rows.push('');
        column = 0;
        if (index === at && letter !== '\n') cursor = { row: rows.length - 1, column };
        if (letter === '\n') return;
      }
      rows[rows.length - 1] += letter;
      column += wide;
    });
    if (at === letters.length) cursor = { row: rows.length - 1, column };
    const hint = this.chat ? 'Write to the agent' : 'What should Brandy do?';
    // A long text shows the part around the cursor.
    const most = Math.max(3, Math.floor(this.screen.height / 2));
    const first = Math.max(0, Math.min(cursor.row - most + 1, rows.length - most));
    const start = below.length;
    rows.slice(first, first + most).forEach((row, index) => {
      const mark = index + first === 0 ? purple('›') : ' ';
      below.push(`${mark} ${letters.length === 0 ? dim(hint) : row}`);
    });
    below.push(dim('─'.repeat(width)), dim(cut(this.footer(), width)));
    return { row: start + cursor.row - first, column: cursor.column + 2 };
  }

  footer() {
    if (/^\/\w*$/.test(this.editor.text)) {
      const found = COMMANDS.filter(([name]) => name.startsWith(this.editor.text));
      if (found.length > 0 && found.length <= 3) return found.map(([name, about]) => `${name}  ${about}`).join('   ');
      if (found.length > 0) return found.map(([name]) => name).join('  ');
    }
    if (this.quitAt > Date.now()) return 'Press Ctrl+C again to leave';
    const parts = [this.chat ? this.view.name : this.place(), this.view.model || this.about?.model, '/help'];
    return parts.filter(Boolean).map(oneLine).join('  ·  ');
  }
  place() {
    const { brand, project } = this.about ?? {};
    return [this.agent, project || brand].filter(Boolean).join(' for ');
  }

  // Lists to pick from

  /** Resolves with the value of the picked option, or null after Esc. */
  pick({ title, lines = [], options, urgent = false, at = 0 }) {
    return new Promise((resolve) => {
      const done = (value) => {
        this.picker = null;
        resolve(value);
        this.paint();
      };
      this.picker = { title, lines, options, urgent, at, done, text: null, shownAt: Date.now() };
      this.paint();
    });
  }
  /** Asks for one line of text. */
  write({ title, secret }) {
    return new Promise((resolve) => {
      const done = (value) => {
        this.picker = null;
        resolve(value);
        this.paint();
      };
      this.picker = { title, lines: [], options: [], done, text: new Editor(split), secret, shownAt: Date.now() };
      this.paint();
    });
  }

  drawPicker(below, width) {
    const { title, lines, options, at, urgent, text } = this.picker;
    const mark = urgent ? orange('?') : purple('?');
    below.push(...wrap(`${mark} ${bold(oneLine(title))}`, width, '  '));
    for (const line of lines) below.push(line);
    if (text) {
      below.push(`${purple('›')} ${text.text}`, dim('Enter to answer, Esc to leave it out'));
      return { row: below.length - 2, column: 2 + widthOf(text.letters.slice(0, text.at).join('')) };
    }
    const most = Math.max(4, this.screen.height - below.length - 4);
    const first = Math.max(0, Math.min(at - Math.floor(most / 2), options.length - most));
    options.slice(first, first + most).forEach(({ label, about }, index) => {
      const here = index + first === at;
      const name = cut(`${index + first + 1}. ${oneLine(label)}`, width - 2);
      const more = about ? cut(`  ${oneLine(about)}`, Math.max(2, width - 2 - widthOf(name))) : '';
      below.push(`${here ? purple('›') : ' '} ${here ? bold(name) : name}${dim(more)}`);
    });
    below.push(dim('Arrow keys and Enter, or the number. Esc goes back'));
    return null;
  }

  pickerKey(name, letter) {
    const { picker } = this;
    if (name === 'escape' || name === 'ctrl-c') return picker.done(null);
    if (picker.text) {
      if (name === 'enter') return picker.done(picker.text.text);
      if (letter) picker.text.insert(letter.replace(/\s+/g, ' '));
      else if (!['newline', 'up', 'down'].includes(name)) picker.text.key(name);
      return this.paint();
    }
    const { options } = picker;
    if (name === 'up' || name === 'down') {
      picker.at = (picker.at + (name === 'up' ? -1 : 1) + options.length) % options.length;
      return this.paint();
    }
    // A question can come up while someone types. That key was not the answer.
    if (picker.urgent && Date.now() - Math.max(picker.shownAt, this.typed) < 400) return;
    if (name === 'enter') return picker.done(options[picker.at].value);
    const found = options.find(({ key }) => key && key === letter?.toLowerCase()) ?? options[Number(letter) - 1];
    if (found) picker.done(found.value);
  }

  // Keys

  key(name) {
    if (this.picker) return this.pickerKey(name);
    if (name === 'ctrl-c') {
      if (this.editor.text) this.editor.set('');
      else if (this.quitAt > Date.now()) return this.leave();
      else {
        if (this.works()) this.stop();
        this.quitAt = Date.now() + TWICE_MS;
        setTimeout(() => this.paint(), TWICE_MS + 50).unref();
      }
      return this.paint();
    }
    if (name === 'ctrl-d') return this.editor.text ? undefined : this.leave();
    if (name === 'escape') return this.works() ? this.stop() : undefined;
    if (name === 'enter') {
      const { letters, at } = this.editor;
      // A backslash at the end works in every terminal, Shift+Enter only in some.
      if (letters[at - 1] === '\\') {
        this.editor.key('backspace');
        this.editor.insert('\n');
        return this.paint();
      }
      const text = this.editor.take().trim();
      this.paint();
      return text && void this.send(text);
    }
    if (name === 'tab') {
      const found = COMMANDS.filter(([one]) => one.startsWith(this.editor.text));
      if (this.editor.text.startsWith('/') && found.length === 1) this.editor.set(found[0][0]);
      return this.paint();
    }
    if (name === 'redraw') {
      this.output.write('\x1b[2J\x1b[H');
      this.screen.shown = this.screen.row = 0;
      return this.paint();
    }
    this.editor.key(name);
    this.paint();
  }
  text(text, pasted) {
    const letters = clean(text);
    if (this.picker) return this.pickerKey('', this.picker.text || pasted ? letters : letters.slice(0, 1));
    this.typed = Date.now();
    this.editor.insert(letters);
    this.paint();
  }

  // The chat

  works = () => this.view.state !== 'idle' || this.sent.length > 0;

  async start() {
    this.input.setRawMode(true);
    this.input.setEncoding('utf8');
    this.reading = readKeys((name) => this.key(name), (text, pasted) => this.text(text, pasted));
    this.input.on('data', this.reading);
    this.output.write('\x1b[?2004h');
    this.output.on('resize', () => {
      this.screen.resized(this.lastDrawn);
      this.log.width = this.screen.width;
      this.paint();
    });
    this.timer = setInterval(() => {
      if (!this.starting && !(this.works() && this.view.state !== 'waiting')) return;
      this.spin = (this.spin + 1) % SPIN.length;
      this.paint();
    }, SPIN_MS);
  }

  async ready() {
    if (this.link && !this.link.closed) return this.link;
    this.since = Date.now();
    this.starting ||= 'Opening Brandy Agents';
    this.paint();
    try {
      this.link = await this.connect();
    } finally {
      this.starting = '';
    }
    this.link.onEvent = (event) => this.hear(event);
    this.link.onClose = () => {
      if (this.over) return;
      this.link = null;
      this.sent = [];
      this.view = { ...this.view, state: 'idle', asks: [] };
      this.picker?.done(null);
      this.note('Brandy Agents was closed. Your next message starts it again.');
    };
    return this.link;
  }
  async ask(action, args) {
    return (await this.ready()).ask(action, args);
  }

  hear(event) {
    if (event.event === 'quit') {
      this.note('Brandy Agents closes for an update. Start "brandy" again in a minute.');
      return this.leave();
    }
    if (event.event === 'locked') return this.note('Brandy Agents was locked. Unlock it in the app.');
    if (event.event === 'again') {
      return void (this.chat && this.ask('open', { chat: this.chat }).catch((error) => this.fail(error)));
    }
    if (event.event !== 'chat' || event.chat !== this.chat) return;
    const { from, items, ...view } = event;
    const before = this.view.state;
    if (before === 'idle' && view.state !== 'idle') this.since = Date.now();
    this.log.take({ from, items });
    for (const item of items) {
      if (item.kind !== 'user') continue;
      const at = this.sent.indexOf(item.text);
      if (at !== -1) this.sent.splice(0, at + 1);
    }
    if (this.back) {
      this.back = false;
      this.log.skipTo(this.log.items.length);
    }
    if (this.first) {
      this.first = false;
      this.log.skipTo(this.log.items.length - LONG_AGO);
      if (this.log.items.length > LONG_AGO) this.above.push(dim('  Earlier messages are in the app.'));
    }
    this.view = view;
    if (before !== 'idle' && view.state === 'idle' && this.log.items.at(-1)?.kind === 'user') {
      this.log.ready(true).forEach((line) => this.above.push(line));
      this.note('No answer came. Type /open to see why in the app.');
    }
    this.paint();
    this.lookAtAsks();
  }

  async lookAtAsks() {
    const open = this.view.asks;
    if (this.picker?.ask && !open.some(({ id }) => id === this.picker.ask)) this.picker.done(undefined);
    if (this.picker) return;
    const ask = open.find(({ id }) => !this.answered.has(id));
    if (!ask) return;
    this.output.write('\x07');
    try {
      await (ask.kind === 'question' ? this.answerQuestion(ask) : this.answerOk(ask));
    } catch (error) {
      this.fail(error);
    }
    this.lookAtAsks();
  }

  async answerOk({ id, title, lines, always }) {
    const { width } = this.screen;
    const shown = lines.flatMap(({ label, text }) => {
      const all = clean(text).split('\n').flatMap((line) => wrap(line, width - 4));
      const most = 12;
      return [
        `  ${dim(`${oneLine(label)}:`)}`,
        ...all.slice(0, most).map((line) => `    ${line}`),
        ...(all.length > most ? [dim(`    … ${all.length - most} more lines, see /open`)] : []),
      ];
    });
    const answer = this.pick({
      title,
      lines: shown.slice(0, Math.max(6, this.screen.height - 12)),
      urgent: true,
      options: [
        { label: 'Yes, this time', value: 'yes', key: 'y' },
        ...(always ? [{ label: 'Yes, always for this tool', value: 'always', key: 'a' }] : []),
        { label: 'No', value: 'no', key: 'n' },
      ],
    });
    this.picker.ask = id;
    const said = await answer;
    if (said === undefined) return; // Answered in the app.
    this.answered.add(id);
    await this.ask('answer', { chat: this.chat, ask: id, answer: said ?? 'no' });
    this.say(...wrap(`  ${said && said !== 'no' ? purple('✓') : orange('✗')} ${dim(`${said && said !== 'no' ? 'You allowed it' : 'You said no'}: ${oneLine(title)}`)}`, width, '    '));
  }

  async answerQuestion({ id, title, fields }) {
    let reply = {};
    this.say('', ...wrap(`${orange('?')} ${bold(oneLine(title))}`, this.screen.width, '  '));
    if (fields.length === 0) {
      const yes = this.pick({ title: 'Go on?', options: [{ label: 'Yes', value: true, key: 'y' }, { label: 'No', value: null, key: 'n' }] });
      this.picker.ask = id;
      reply = (await yes) ? {} : null;
    }
    for (const field of fields) {
      const answer =
        field.type === 'text' || field.type === 'number'
          ? this.write({ title: field.title })
          : this.pick({
              title: field.title,
              options: field.options?.map(({ value, title: label }) => ({ value, label })) ?? [
                { label: 'Yes', value: true, key: 'y' },
                { label: 'No', value: false, key: 'n' },
              ],
            });
      this.picker.ask = id;
      const value = await answer;
      if (value === undefined && !this.view.asks.some((ask) => ask.id === id)) return;
      if ((value === null || value === '') && field.needed) {
        reply = null;
        break;
      }
      if (value !== null && value !== '') reply[field.name] = field.type === 'number' ? Number(value) : value;
      this.say(...wrap(`  ${dim(`${oneLine(field.title)}:`)} ${oneLine(String(value ?? 'no answer'))}`, this.screen.width, '    '));
    }
    this.answered.add(id);
    await this.ask('reply', { chat: this.chat, ask: id, reply });
  }

  stop() {
    this.sent = [];
    if (this.chat && this.link) this.link.ask('stop', { chat: this.chat }).catch((error) => this.fail(error));
  }

  async send(text) {
    if (/^\/\w+(\s|$)/.test(text)) return this.command(text);
    if (this.busyStarting) return this.note('One moment, the chat is still starting.');
    this.since = this.works() ? this.since : Date.now();
    this.sent.push(text);
    this.paint();
    try {
      if (this.chat) {
        const lost = !this.link;
        if (lost) await this.openChat(this.chat, false);
        return await this.ask('say', { chat: this.chat, text });
      }
      this.busyStarting = true;
      const { chat } = await this.ready().then((link) => {
        this.starting = 'Starting';
        const { dir, brand, agent } = this;
        // The first news of the chat can arrive before the answer that names it.
        const early = [];
        link.onEvent = (event) => early.push(event);
        return link
          .ask('start', { dir, brand, agent, text })
          .then((made) => {
            this.fresh(made.chat);
            return made;
          })
          .finally(() => {
            link.onEvent = (event) => this.hear(event);
            this.starting = '';
            early.forEach((event) => this.hear(event));
          });
      });
      this.chat = chat;
    } catch (error) {
      this.sent = [];
      // So that the text is not lost.
      if (!this.editor.text) this.editor.set(text);
      this.fail(error);
    } finally {
      this.busyStarting = false;
      this.paint();
    }
  }

  fresh(chat) {
    this.chat = chat;
    this.log = new ChatLog(this.screen.width);
    this.answered.clear();
    this.view = { state: 'idle', doing: '', checklist: null, asks: [], name: '', model: '' };
  }

  async openChat(chat, show = true) {
    if (this.chat && this.chat !== chat && this.link) this.link.ask('unwatch', { chat: this.chat }).catch(() => {});
    const { log } = this;
    this.fresh(chat);
    this.first = show;
    // What is on the screen stays there. Only what comes after it is new.
    this.back = !show;
    if (!show) this.log = log;
    await this.ask('open', { chat });
  }

  async hello() {
    this.about = await this.ask('hello', { dir: this.dir, brand: this.brand });
    const { brand, project, model } = this.about;
    const facts = [['Folder', this.dir], ['Brand', project ? `${brand}, project ${project}` : brand], ['Agent', this.agent], ['Model', model]];
    this.say(
      '',
      `${purple('✦')} ${bold('Brandy Agents')}`,
      ...facts.filter(([, value]) => value).map(([name, value]) => cut(`  ${dim(name.padEnd(7))} ${oneLine(value)}`, this.screen.width)),
      ''
    );
    if (!model) this.note('No AI model is set up yet. Open the app and connect one first.');
  }

  async command(text) {
    const [name, ...rest] = text.split(/\s+/);
    const given = rest.join(' ');
    const jobs = {
      '/help': () => this.say('', ...COMMANDS.map(([one, about]) => `  ${purple(one.padEnd(9))} ${dim(about)}`), '', dim('  A new line: Ctrl+J, or \\ and Enter. Stop: Esc.')),
      '/exit': () => this.leave(),
      '/quit': () => this.leave(),
      '/stop': () => this.stop(),
      '/new': () => {
        if (this.chat) this.link?.ask('unwatch', { chat: this.chat }).catch(() => {});
        this.fresh(null);
        this.say('', dim('  New chat'));
      },
      '/open': async () => {
        if (!this.chat) return this.note('There is no chat yet. Write something first.');
        await this.ask('show', { chat: this.chat });
      },
      '/chats': () => this.pickChat(),
      '/agent': async () => {
        const { agents } = this.about ?? (await this.ask('hello', { dir: this.dir }));
        const options = [{ label: 'Brandy', about: 'All-rounder', value: '' }, ...agents.map((one) => ({ label: one.name, about: one.about, value: one.name }))];
        const found = given && options.find(({ label }) => label.toLowerCase() === given.toLowerCase());
        const agent = found ? found.value : await this.pick({ title: 'Which agent for the next chat?', options });
        if (agent === null) return;
        this.agent = agent;
        await jobs['/new']();
      },
      '/brand': async () => {
        const { brands } = await this.ask('hello', { dir: this.dir });
        if (brands.length === 0) return this.note('There is no brand yet. Set one up in the app.');
        const brand = given || (await this.pick({ title: 'Which brand for the next chat?', options: brands.map((label) => ({ label, value: label })) }));
        if (!brand) return;
        this.about = await this.ask('hello', { dir: this.dir, brand });
        this.brand = brand;
        await jobs['/new']();
      },
      '/model': async () => {
        if (!this.chat) return this.note('Start the chat first. New chats use the model picked in the app.');
        this.say(dim('  Looking up the models'));
        const groups = await this.ask('models', {});
        const options = groups.flatMap((group) => group.models.map((model) => ({ label: model.label, about: [group.name, model.about].filter(Boolean).join(', '), value: model })));
        const model = await this.pick({ title: 'Which model for this chat?', options, at: Math.max(0, options.findIndex(({ label }) => label === this.view.model)) });
        if (!model) return;
        await this.ask('model', { chat: this.chat, provider: model.provider, model: model.model });
        this.say(`  ${purple('✓')} ${dim(`This chat now uses ${oneLine(model.label)}`)}`);
      },
      '/access': async () => {
        if (!this.chat) return this.note('Start the chat first. New chats begin as you set it in the app.');
        const { access } = this.about ?? (await this.ask('hello', { dir: this.dir }));
        const level = await this.pick({ title: 'How often should agents ask in this chat?', options: access.map(({ id, label, description }) => ({ label, about: description, value: id })) });
        if (!level) return;
        await this.ask('access', { chat: this.chat, level });
        this.say(`  ${purple('✓')} ${dim(access.find(({ id }) => id === level).label)}`);
      },
    };
    if (!jobs[name]) return this.note(`There is no ${name}. Type /help for the list.`);
    try {
      await jobs[name]();
    } catch (error) {
      this.fail(error);
    }
    this.lookAtAsks();
  }

  async pickChat() {
    const chats = await this.ask('chats', {});
    if (chats.length === 0) return this.note('There are no chats yet.');
    // The chats of this folder are the likely ones.
    const sorted = [...chats].sort((a, b) => sameFolder(b.dir, this.dir) - sameFolder(a.dir, this.dir));
    const chat = await this.pick({
      title: 'Which chat?',
      options: sorted.map((one) => ({
        label: one.name || 'Chat',
        about: [one.working && 'working', one.agent, one.brand, ago(one.at)].filter(Boolean).join(', '),
        value: one.id,
      })),
    });
    if (chat) await this.openChat(chat);
    return chat;
  }

  leave(code = 0) {
    if (this.over) return;
    this.over = true;
    clearInterval(this.timer);
    if (this.reading) {
      this.screen.draw([...this.above.splice(0), ...this.log.ready(true)], []);
      this.over = 'left';
      this.output.write('\x1b[?2004l\x1b[?25h');
      this.input.off('data', this.reading);
      this.input.setRawMode(false);
      this.input.pause();
    }
    this.link?.close();
    this.finish?.(code);
  }
  done = new Promise((resolve) => (this.finish = resolve));
}
