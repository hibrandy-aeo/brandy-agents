// Finds VS Code on this computer and puts our extension in it, with VS Code's own command.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { cleanEnv } from './link.mjs';

export const EXTENSION = 'brandilite.brandy-agents';
const WAIT_MS = 120_000;

const EDITORS = [
  { name: 'VS Code', folder: 'Microsoft VS Code', command: 'code', home: '.vscode', program: 'Code' },
  { name: 'VS Code Insiders', folder: 'Microsoft VS Code Insiders', command: 'code-insiders', home: '.vscode-insiders', program: 'Code - Insiders' },
];

/** Every VS Code here: its name, its command and the folder of its extensions. */
export function findEditors({ env = process.env, platform = process.platform, home = homedir() } = {}) {
  const join = platform === 'win32' ? path.win32.join : path.join;
  const at = (file) => existsSync(platform === process.platform ? file : file.replaceAll('\\', '/'));
  const onPath = (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  return EDITORS.flatMap(({ name, folder, command, home: own, program }) => {
    const file = platform === 'win32' ? `${command}.cmd` : command;
    const usual =
      platform === 'win32'
        ? [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean).map((root) => join(root, folder, 'bin'))
        : [];
    // Other editors made from VS Code bring a "code" of their own.
    const real = (dir) => platform !== 'win32' || at(join(dir, '..', `${program}.exe`));
    const dir = [...usual, ...onPath.filter(real)].find((one) => at(join(one, file)));
    return dir ? [{ name, command: join(dir, file), extensions: join(home, own, 'extensions') }] : [];
  });
}

export function installedVersion({ extensions }) {
  try {
    const list = JSON.parse(readFileSync(path.join(extensions, 'extensions.json'), 'utf8'));
    return list.find(({ identifier }) => identifier?.id?.toLowerCase() === EXTENSION)?.version ?? null;
  } catch {
    return null;
  }
}

function run(command, args, { env = process.env, platform = process.platform } = {}) {
  return new Promise((resolve, reject) => {
    const usual = { env: cleanEnv(env), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: WAIT_MS };
    // Windows only starts a .cmd through its command line, which takes the quotes as they are.
    const child =
      platform === 'win32'
        ? spawn('cmd.exe', ['/d', '/s', '/c', `"${[command, ...args].map((part) => `"${part}"`).join(' ')}"`], { ...usual, windowsVerbatimArguments: true })
        : spawn(command, args, usual);
    let text = '';
    child.stdout.on('data', (chunk) => (text += chunk));
    child.stderr.on('data', (chunk) => (text += chunk));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(text) : reject(new Error(text.trim().split('\n').at(-1) || `VS Code stopped with ${code}.`))));
  });
}

export const addTo = (editor, vsix, options) => run(editor.command, ['--install-extension', vsix, '--force'], options);
export const removeFrom = (editor, options) => run(editor.command, ['--uninstall-extension', EXTENSION], options);
