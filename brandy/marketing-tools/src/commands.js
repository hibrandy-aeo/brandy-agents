// Which of the user's rules a command line falls under. It is a safety net and not a wall:
// it reads the text of a command, so it asks once too often rather than once too little.
import path from 'node:path';

const any = (...patterns) => new RegExp(patterns.map((p) => `(?:${p.source})`).join('|'), 'i');

/** The spots where a program can start: also after a pipe, in brackets, in quotes or behind "sudo". */
const START =
  '(?:^|[;&|({`"\']|\\b(?:then|do|else|sudo|command|exec|eval|nohup|time|env)\\s|\\bxargs\\b.*\\s|-exec(?:dir)?\\s|\\s[/-][ck]\\s|\\bexist\\s+\\S+\\s|^\\s*\\w+=\\S*\\s)\\s*(?:[^\\s"\'`;|&]*[\\\\/])?';
const END = '(?:\\.exe)?(?=$|[\\s"\'`;&|)}])';
const program = (names) => new RegExp(`${START}(?:${names})${END}`);
/** A name that no ordinary sentence has, so it counts wherever it stands. */
const named = (names) => new RegExp(`(?<![\\w-])(?:${names})${END}`);

const DELETE = any(
  program('rm|del|erase|rd|ri|shred|unlink|truncate'),
  named('rmdir|sdelete|mkfs(?:\\.\\w+)?|diskpart|format-volume|clear-(?:content|recyclebin|disk)|remove-(?:item|itemproperty|partition)'),
  /\brm\s+-/,
  /\bformat(?:\.com)?\s+[a-z]:/,
  /\bfind\b.*\s-delete\b/,
  /\brsync\b.*\s--delete/,
  /\brobocopy\b.*\s\/(?:mir|purge|mov|move)\b/,
  /\bdd\b.*\bof=/,
  /\bcipher\b.*\/w/,
  /\b(?:vssadmin|wbadmin)\s+delete\b/,
  /\bgit\s+(?:clean\b|reset\s+--hard|checkout\s+(?:--\s|\.)|restore\s)/
);
const DELETE_CODE =
  /\brmtree\b|\bos\.(?:remove|unlink|rmdir|removedirs)\b|\.unlink\(|\b(?:rm|unlink|rmdir)Sync\b|\bfs(?:\.promises)?\.(?:rm|unlink|rmdir)\(|\bsend2trash\b|::delete\w*\(|\.delete\(\)|\bFileUtils\.rm|\bFile\.delete\b/i;

const RUNNERS = '(?:ba|z|da|fi)?sh|cmd|powershell|pwsh|python[\\d.]*|node|perl|ruby|iex|invoke-expression';
const SYSTEM = any(
  program('shutdown|reboot|logoff|kill|sudo|doas|iex|at'),
  named('(?:restart|stop)-computer|bcdedit|netsh|setx|takeown|icacls|taskkill|pkill|killall|stop-process|crontab|launchctl|systemctl|runas|msiexec|invoke-expression|set-executionpolicy|(?:set|add)-mppreference|(?:new|set|stop|remove)-service|(?:new|register|set|unregister)-scheduledtask'),
  /\breg(?:\.exe)?\s+(?:add|delete|import|copy|load|restore)\b|\bhk(?:lm|cu|cr|u|cc):|\bhkey_/,
  /\bschtasks\b.*\/(?:create|delete|change|run|end)\b/,
  /\bsc(?:\.exe)?\s+(?:create|delete|config|stop|start)\b/,
  /\bnet1?\s+(?:user|localgroup|stop|start|share)\b/,
  /\b(?:winget|choco|scoop|brew|apt|apt-get|dnf|yum|pacman|snap)\s+(?:-\S+\s+)*(?:install|uninstall|upgrade|remove|-S)\b/,
  /\bpip[\d.]*\s+(?:install|uninstall)\b|\bnpm\s.*(?:\s-g\b|--global)|\b(?:yarn|pnpm)\s+(?:global|add\s+-g)\b/,
  /\bch(?:mod|own)\s+-\w*R/,
  /-verb\s+runas\b/,
  /\s-e(?:nc|ncodedcommand|c)?\s+[a-z0-9+/=]{8,}|\bfrombase64string\b|\bcertutil\b.*-(?:urlcache|decode)/,
  new RegExp(`\\|\\s*(?:sudo\\s+)?(?:${RUNNERS})(?=$|[\\s;&|)"'])`),
  /\bdrivers[\\/]etc[\\/]hosts\b/,
  /\bhttps?:.*\.(?:exe|msi|ps1|bat|cmd|scr|vbs|dmg|pkg|appimage)\b/
);

const SEND = any(program('sendmail|mailx?|mutt'), named('send-mailmessage'), /-comobject\s+["']?outlook/);
const SEND_CODE = /\bsmtplib\b|\bnodemailer\b/i;

const PUBLISH = any(
  /\bcurl\b.*\s(?:-[a-z]*[dFT]\b|--data\S*|--form\S*|--json|--upload-file|(?:-X|--request)\s*["']?(?:post|put|patch|delete))/,
  /\bwget\b.*\s--(?:post|body|method)/,
  /-method\s+["']?(?:post|put|patch|delete)/,
  /\bgit\s+push\b|\b(?:npm|yarn|pnpm|cargo)\s+publish\b|\b(?:vercel|netlify|wrangler|firebase)\b.*\b(?:deploy|publish)\b/,
  program('scp|sftp|ftp')
);
const PUBLISH_CODE = /\b(?:requests|httpx|axios|session)\.(?:post|put|patch|delete)\(|method["']?\s*[:=]\s*["'](?:post|put|patch|delete)/i;

const PLACES = 'home|userprofile|homepath|homedrive|appdata|localappdata|programdata|public|onedrive\\w*|systemroot|windir|systemdrive|(?:brandy|goose)_\\w+';
const PLACE = any(
  new RegExp(`\\$(?:env:)?(?:${PLACES})\\b`),
  new RegExp(`\\$\\{(?:env:)?(?:${PLACES})\\}`),
  new RegExp(`%(?:${PLACES})%`),
  new RegExp(`\\b(?:environ(?:\\.get)?[\\[(]|getenv\\(|process\\.env[.\\[])\\s*["']?(?:${PLACES})\\b`),
  /(?:^|[\s"'`=(>])~(?=$|[\\/\s"'`;])|\bexpanduser\(|\bPath\.home\(|\bhomedir\(/,
  /(?:^|[\s"'`=(])\\\\[\w.$-]+\\\w/
);

/** Programs, fonts and scratch space. Using them touches nothing of the user's. */
const FREE = any(
  /^[a-z]:\/program files(?: \(x86\))?\//,
  /^[a-z]:\/windows\/(?:fonts\/|.*\.(?:exe|com)$)/,
  /\/appdata\/local\/(?:temp|programs)(?:\/|$)/,
  /^\/(?:usr|bin|sbin|opt|lib|lib64|nix|tmp|private\/tmp|var\/folders|applications|system)(?:\/|$)/,
  /^\/library\/(?:fonts|frameworks)\//,
  /^\/dev\/(?:null|stdin|stdout|stderr|tty|fd\/\d+)$/
);

const slashes = (text) => text.replace(/[\\/]+/g, '/');
const isWindows = (dir) => /^[a-z]:|^\\\\/i.test(dir);

/** True when a full path lies in one of the folders. Drive letters and names ignore case, as Windows does. */
function within(file, folders, windows) {
  const lib = windows ? path.win32 : path.posix;
  const same = (text) => (windows ? text.toLowerCase() : text);
  return folders.some((folder) => {
    const rel = lib.relative(same(folder), same(file));
    return !lib.isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..';
  });
}

const DRIVE = /(?<![a-z0-9])[a-z]:(?=[\\/]|$|[\s"'`;])|(?<=^|[\s"'`=(>])\/[a-z](?=\/)/gi;
/** In a program "for c in r:" names no drive, so a letter alone counts only between quotes. */
const DRIVE_IN_CODE = /(?<![a-z0-9])[a-z]:(?=[\\/])|(?<=["'`])[a-z]:(?=["'`])|(?<=^|[\s"'`=(>])\/[a-z](?=\/)/gi;
const ROOT = /(?<=^|[\s"'`=(><])\/(?=[\w.~-]|$|[\s"'`;])/g;

/** Full paths in a text. In quotes a path runs to the closing quote, else to the next space. */
function pathsIn(text, { windows, folders, code }) {
  const found = [];
  const start = !windows ? ROOT : code ? DRIVE_IN_CODE : DRIVE;
  const plain = windows ? text.replace(/\\\\/g, '\\') : text;
  for (const match of plain.matchAll(start)) {
    const rest = plain.slice(match.index);
    const quote = /["'`]/.exec(plain[match.index - 1] ?? '')?.[0];
    let file = quote ? rest.split(quote)[0] : BARE.exec(rest)[0];
    // The folder of a brand may have spaces, and small models forget the quotes.
    for (const folder of quote ? [] : folders) {
      const head = rest.slice(0, folder.length);
      if (slashes(head).toLowerCase() === slashes(folder).toLowerCase()) file = head + BARE.exec(rest.slice(folder.length))[0];
    }
    found.push(windows ? file.replace(/^\/([a-z])\//i, '$1:/') : file);
  }
  return found;
}
const BARE = /^[^\s"'`;|&<>(),]*/;
const UPWARD = /(?:^|[\s"'`=(>])((?:[^\s"'`<>|;&()=]*[\\/])?\.\.(?:[\\/][^\s"'`<>|;&()]*)?)(?=$|[\s"'`<>|;&()])/g;
/** In a script "/a/b" is mostly part of a web address, so only places that hold someone's files count. */
const REAL_PLACE = /^\/(?:home|users|root|etc|mnt|media|volumes|var|private)\//i;

const CODE_IN_LINE = /\b(?:python[\d.]*|node|perl|ruby)(?:\.exe)?["']?\s(?:[^|;&]*\s)?-(?:c|e|p)\s/i;

function leaves(own, inner, { dir, cwd, free }) {
  const windows = isWindows(dir);
  const lib = windows ? path.win32 : path.posix;
  const from = cwd ? lib.resolve(dir, cwd) : dir;
  const folders = [dir, ...free];
  const away = (file) => {
    const full = lib.normalize(file);
    return !within(full, folders, windows) && !FREE.test(slashes(full));
  };
  if (!within(from, folders, windows) || [...own, ...inner.map(({ text }) => text)].some((text) => PLACE.test(text))) return true;
  const climbs = ([, up]) => !lib.isAbsolute(up) && !within(lib.resolve(from, up), folders, windows);
  if (own.some((text) => [...text.matchAll(UPWARD)].some(climbs) || pathsIn(text, { windows, folders, code: CODE_IN_LINE.test(text) }).some(away))) return true;
  return inner.some(({ text, code }) => pathsIn(text, { windows, folders, code }).some((file) => (windows || REAL_PLACE.test(file)) && away(file)));
}

const PIECE = 2000;
/** Lines, with very long ones in overlapping pieces: the patterns look far ahead, which gets slow. */
const pieces = (text) =>
  text.split(/\r?\n/).flatMap((line) => (line.length <= PIECE ? [line] : Array.from({ length: Math.ceil(line.length / PIECE) }, (_, i) => line.slice(i * PIECE, (i + 1) * PIECE + 300))));

const BODY = /<<-?\s*(["']?)(\w+)\1([^\n]*)\n([\s\S]*?)\n\s*\2(?!\w)|@(["'])\r?\n([\s\S]*?)\r?\n\5@/g;
const SHELL_FILE = /\.(?:sh|ps1|bat|cmd)$/i;

/** Takes the text that a command carries along out of it. What only goes into a file for people is left out. */
function unpack(command) {
  const bodies = [];
  const line = command.replace(BODY, (_all, _q, _word, rest, here, _at, string) => {
    bodies.push(here ?? string);
    return ` ${rest ?? ''}\n`;
  });
  const shell = /\b(?:(?:ba|z)?sh|cmd|powershell|pwsh)\b|\.(?:sh|ps1|bat|cmd)\b/i.test(line);
  const code = /\b(?:python[\d.]*|node|perl|ruby)\b|\.(?:py|[mc]?js|rb)\b/i.test(line);
  return { line, shell: shell ? bodies : [], code: code && !shell ? bodies : [] };
}

/** What a program text hands to a shell. */
const shellCalls = (text) =>
  /\b(?:system|popen|subprocess|exec\w*|spawn\w*|child_process|shell)\b/i.test(text)
    ? [...text.matchAll(/(["'`])((?:(?!\1).)+)\1/g)].map(([, , inside]) => inside)
    : [];

/**
 * The rules that fit a command, the weightiest first and 'command' last. `scripts` holds the
 * files that it starts, `free` the folders outside of `dir` that it may use.
 */
export function commandKinds(command, { dir, cwd, free = [], scripts = [] } = {}) {
  const { line, shell, code } = unpack(command);
  for (const { name, text } of scripts) (SHELL_FILE.test(name) ? shell : code).push(text);
  const own = pieces(line);
  const inner = [
    ...shell.flatMap(pieces).map((text) => ({ text, code: false })),
    ...code.flatMap(pieces).map((text) => ({ text, code: true })),
  ];
  const run = [line, ...shell, ...code.flatMap(shellCalls)].flatMap(pieces);
  const all = [...own, ...inner.map(({ text }) => text)];
  const does = (pattern) => run.some((one) => pattern.test(one));
  return [
    ...(does(DELETE) || all.some((text) => DELETE_CODE.test(text)) ? ['delete'] : []),
    ...(does(SYSTEM) ? ['system'] : []),
    ...(does(SEND) || all.some((text) => SEND_CODE.test(text)) ? ['send'] : []),
    ...(does(PUBLISH) || all.some((text) => PUBLISH_CODE.test(text)) ? ['publish'] : []),
    ...(dir && leaves(own, inner, { dir, cwd, free }) ? ['outside'] : []),
    'command',
  ];
}

const SCRIPT = '\\.(?:py|[mc]?js|rb|vbs|ps1|bat|cmd|sh)';
const SCRIPTS = new RegExp(`"([^"]+${SCRIPT})"|'([^']+${SCRIPT})'|([^\\s"'\`;|&<>()]+${SCRIPT})(?=$|[\\s;|&)])`, 'gi');

/** Script files that a command starts, as written in it. */
export const scriptsIn = (command) => [...command.matchAll(SCRIPTS)].map(([, double, single, bare]) => double ?? single ?? bare);
