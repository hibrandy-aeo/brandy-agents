// "brandy" in a terminal. The agents work in the app, which this starts in the background.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { findEditors, installedVersion, removeFrom } from '../../../vscode-extension/src/editors.mjs';
import { configDirOf, openLink, readRecord, recordFile } from '../../../vscode-extension/src/link.mjs';
import { ago, Chat, sameFolder } from './chat.js';
import { clean, dim, oneLine, orange, purple } from './text.js';

const HELP = `Brandy Agents in your terminal

  brandy                      Start a chat about this folder
  brandy "your task"          Start it with a task
  brandy -c, --continue       Go on with the last chat of this folder
  brandy chats                Pick an earlier chat
  brandy -p "your task"       Print the answer and end, for scripts
  something | brandy -p "…"   Give the task a text to work with
  brandy open                 Open the last chat of this folder in the app

  --agent <name>              Work with one agent, such as "Copywriter"
  --brand <name>              Work for one of your brands
  -h, --help                  Show this
  -v, --version               Show the version

Your agents, brands, plans and models are the ones of the app.
`;

export class UsageError extends Error {}

export function readArgs(args) {
  const read = { task: [], print: false, resume: false, job: 'chat', brand: '', agent: '' };
  const flags = {
    '-p': () => (read.print = true),
    '--print': () => (read.print = true),
    '-c': () => (read.resume = true),
    '--continue': () => (read.resume = true),
    '-h': () => (read.job = 'help'),
    '--help': () => (read.job = 'help'),
    '-v': () => (read.job = 'version'),
    '--version': () => (read.job = 'version'),
    '--gone': () => (read.job = 'gone'),
  };
  const rest = [...args];
  while (rest.length > 0) {
    const arg = rest.shift();
    const [, name, value] = /^--(brand|agent)(?:=(.*))?$/s.exec(arg) ?? [];
    if (arg === '--') read.task.push(...rest.splice(0));
    else if (name) {
      read[name] = value ?? rest.shift() ?? '';
      if (!read[name]) throw new UsageError(`Write a name after --${name}.`);
    } else if (flags[arg]) flags[arg]();
    else if (/^-./.test(arg)) throw new UsageError(`There is no ${arg}. "brandy --help" shows what there is.`);
    else read.task.push(arg);
  }
  const only = read.task.length === 1 && read.job === 'chat' ? read.task[0] : '';
  if (['chats', 'open', 'help'].includes(only)) Object.assign(read, { job: only, task: [] });
  return { ...read, task: read.task.join(' ').trim() };
}

/** Where the app is when it never wrote that down: around this program. */
export function appProgram(own = process.execPath, platform = process.platform) {
  const resources = path.dirname(path.dirname(own));
  if (platform === 'win32') return path.join(resources, '..', 'Brandy Agents.exe');
  if (platform === 'darwin') return path.join(resources, '..', 'MacOS', 'Brandy Agents');
  return path.join(resources, '..', 'Brandy Agents');
}

const PIPE_MS = 2000;
/** Some programs leave the input open and never write to it. With a task there is no need to wait. */
const readAll = (stream, hasTask) =>
  new Promise((resolve, reject) => {
    let text = '';
    const done = () => {
      clearTimeout(timer);
      stream.pause();
      resolve(text.trim());
    };
    const timer = hasTask ? setTimeout(done, PIPE_MS) : null;
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      clearTimeout(timer);
      text += chunk;
    });
    stream.on('end', done);
    stream.on('error', reject);
  });

/** The folders where the user said that agents may work from here. */
const trustFile = (configDir) => path.join(configDir, 'brandy', 'terminal.json');
function readTrust(configDir) {
  try {
    return JSON.parse(readFileSync(trustFile(configDir), 'utf8')).folders ?? [];
  } catch {
    return [];
  }
}
async function mayWorkHere(chat, configDir) {
  const folders = readTrust(configDir);
  if (folders.some((dir) => sameFolder(dir, chat.dir))) return true;
  const wide = sameFolder(chat.dir, homedir()) || path.dirname(chat.dir) === chat.dir;
  const yes = await chat.pick({
    title: `May agents work in ${chat.dir}?`,
    lines: [
      dim('  They can read, change and add files here, with the rules you set in the app.'),
      ...(wide ? [`  ${orange('!')} This is a very large folder. One folder for the job is safer.`] : []),
    ],
    options: [
      { label: 'Yes', value: true, key: 'y' },
      { label: 'No', value: false, key: 'n' },
    ],
  });
  if (!yes) return false;
  mkdirSync(path.dirname(trustFile(configDir)), { recursive: true });
  writeFileSync(trustFile(configDir), JSON.stringify({ folders: [...folders, chat.dir] }, null, 2));
  return true;
}

const lastHere = (chats, dir) => chats.find((one) => sameFolder(one.dir, dir));

/** Prints only the answer, so that another program can read it. Questions are told on the side. */
export async function print({ link, dir, task, brand, agent, resume, out = process.stdout, err = process.stderr }) {
  let chat = null;
  let items = [];
  let worked = false;
  let settle = null;
  const told = new Set();
  const early = [];
  return new Promise((resolve, reject) => {
    const hear = (event) => {
      if (event.event === 'quit') return reject(new Error('Brandy Agents closed for an update.'));
      if (event.event !== 'chat' || event.chat !== chat) return;
      items = [...items.slice(0, event.from), ...event.items];
      if (event.state !== 'idle') worked = true;
      for (const { id, title } of event.asks) {
        if (told.has(id)) continue;
        told.add(id);
        err.write(`${oneLine(title)}. It waits for your answer: open Brandy Agents, or type "brandy -c" in this folder.\n`);
      }
      clearTimeout(settle);
      // Between two steps a chat can rest for a moment.
      if (worked && event.state === 'idle') settle = setTimeout(finish, 700);
    };
    const finish = () => {
      const turn = items.slice(items.findLastIndex(({ kind }) => kind === 'user') + 1);
      const text = turn.filter(({ kind }) => kind === 'text').map((item) => item.text).join('\n\n');
      for (const { title, path: file } of turn.filter(({ kind }) => kind === 'file')) err.write(`${oneLine(title)}: ${oneLine(file)}\n`);
      if (text) out.write(`${out.isTTY ? clean(text) : text}\n`);
      const note = turn.findLast(({ kind }) => kind === 'note');
      if (!text) err.write(`${note ? oneLine(note.text) : 'No answer came. "brandy open" shows the chat in the app.'}\n`);
      resolve(text ? 0 : 1);
    };
    link.onEvent = (event) => (chat ? hear(event) : early.push(event));
    link.onClose = () => reject(new Error('Brandy Agents was closed.'));
    (async () => {
      const last = resume ? lastHere(await link.ask('chats'), dir) : null;
      if (resume && !last) throw new Error('There is no chat in this folder yet.');
      if (last) {
        chat = last.id;
        await link.ask('open', { chat });
        worked = false;
        await link.ask('say', { chat, text: task });
      } else {
        chat = (await link.ask('start', { dir, text: task, brand, agent })).chat;
        early.forEach(hear);
      }
    })().catch(reject);
  });
}

/** For the uninstaller: takes the extension out of VS Code, and forgets where the app was. */
async function gone(configDir) {
  for (const editor of findEditors()) {
    if (installedVersion(editor) !== null) await removeFrom(editor).catch(() => {});
  }
  rmSync(recordFile(configDir), { force: true });
}

async function interactive({ job, task, resume, brand, agent }, configDir) {
  const dir = process.cwd();
  const connect = () => openLink({ who: 'terminal', exe: appProgram(), configDir });
  const chat = new Chat({ connect, dir, brand, agent });
  await chat.start();
  process.on('SIGTERM', () => chat.leave());
  process.on('SIGHUP', () => chat.leave());
  try {
    if (!(await mayWorkHere(chat, configDir))) return chat.leave(1);
    await chat.hello();
    if (job === 'chats') await chat.pickChat();
    else if (resume) {
      const last = lastHere(await chat.ask('chats', {}), dir);
      if (last) {
        chat.say(dim(`  ${oneLine(last.name)}, ${ago(last.at)}`));
        await chat.openChat(last.id);
      } else chat.note('There is no chat in this folder yet. This starts a new one.');
    }
    if (task) await chat.send(task);
  } catch (error) {
    chat.note(error.message);
    if (['missing', 'late', 'old', 'locked'].includes(error.code) || !chat.about) chat.leave(1);
  }
  return chat.done;
}

export async function runCli(args) {
  const configDir = configDirOf();
  const fail = (text) => {
    process.stderr.write(`${text}\n`);
    return 1;
  };
  let read;
  try {
    read = readArgs(args);
  } catch (error) {
    return fail(error.message);
  }
  if (read.job === 'gone') return gone(configDir).then(() => 0);
  if (read.job === 'help') {
    process.stdout.write(HELP);
    return 0;
  }
  if (read.job === 'version') {
    process.stdout.write(`Brandy Agents ${readRecord(configDir)?.version ?? ''}\n`);
    return 0;
  }
  // The agents of the app can use a terminal too. Here one could answer its own questions.
  if (process.env.BRANDY_AGENT) return fail('This command is for the user of this computer, not for agents.');

  const talks = process.stdin.isTTY && process.stdout.isTTY;
  if (talks && !read.print && read.job !== 'open') return interactive(read, configDir);

  const piped = process.stdin.isTTY ? '' : await readAll(process.stdin, !!read.task || read.job === 'open');
  const task = [read.task, piped].filter(Boolean).join('\n\n');
  if (!task && read.job !== 'open') return fail('Write a task, such as: brandy -p "Sum up notes.md"');
  let link;
  try {
    link = await openLink({
      who: 'terminal',
      exe: appProgram(),
      configDir,
      onStarting: () => process.stderr.isTTY && process.stderr.write(`${purple('✦')} Opening Brandy Agents…\n`),
    });
    if (read.job === 'open') {
      const last = lastHere(await link.ask('chats'), process.cwd());
      if (!last) return fail('There is no chat in this folder yet.');
      await link.ask('show', { chat: last.id });
      return 0;
    }
    return await print({ ...read, link, dir: process.cwd(), task });
  } catch (error) {
    return fail(error.message);
  } finally {
    if (link) {
      link.onClose = () => {};
      link.close();
    }
  }
}

