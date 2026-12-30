// The user's guardrails, checked before every tool call in every access mode, also in
// scheduled work. Pure functions: guard-hook.js does the reading, asking and writing.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandKinds } from './commands.js';
import { pathOf } from './files/local.js';

export const KINDS = ['send', 'publish', 'spend', 'delete', 'system', 'outside', 'command'];

export const DEFAULTS = {
  on: true,
  actions: { send: 'ask', publish: 'ask', spend: 'ask', delete: 'ask', system: 'ask', outside: 'ask', command: 'allow' },
  sendLimit: 0,
  blockSecrets: true,
  bannedWords: [],
  blockedSites: [],
  notes: '',
};

const CHOICES = new Set(['allow', 'ask', 'never']);
const strings = (value) =>
  Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()) : [];

export function readRules(value) {
  const input = value && typeof value === 'object' ? value : {};
  const actions = { ...DEFAULTS.actions };
  for (const kind of KINDS) if (CHOICES.has(input.actions?.[kind])) actions[kind] = input.actions[kind];
  return {
    on: input.on !== false,
    actions,
    sendLimit: Number.isInteger(input.sendLimit) && input.sendLimit > 0 ? input.sendLimit : 0,
    blockSecrets: input.blockSecrets !== false,
    bannedWords: strings(input.bannedWords),
    blockedSites: strings(input.blockedSites).map(siteName).filter(Boolean),
    notes: typeof input.notes === 'string' ? input.notes : '',
  };
}

export function siteName(text) {
  const host = text.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^\*?\.?(www\.)?/, '').split(/[/?#:]/)[0];
  return /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(host) ? host : '';
}

const LOOK = new Set(
  'get list search read fetch find query check describe count preview analyze analyse lookup view show estimate validate summarize inspect browse scrape crawl map extract compare draft suggest recommend whoami ping help load recall retrieve status export download'.split(' ')
);
const SPEND = new Set('pay purchase buy charge refund checkout transfer payout topup'.split(' '));
const SEND = new Set('send reply forward sms dm outreach enroll invite notify call message email mail'.split(' '));
const PUBLISH = new Set('publish tweet post schedule share deploy release launch comment pin reel story'.split(' '));
const DELETE = new Set('delete remove destroy drop purge trash wipe erase truncate cancel revoke unpublish archive'.split(' '));
const CHANGE = new Set('create update edit set add change enable resume start activate increase write insert upload submit approve'.split(' '));
const MONEY_THINGS = new Set('budget bid bids campaign campaigns ad ads adset adsets invoice payment payments order subscription'.split(' '));

/** Our own tools and the engine's. They work on this computer, so names such as "post" mean nothing here. */
const LOCAL = new Set(
  'marketing search threads buddy checklist developer summon memory apps autovisualiser todo chatrecall extensionmanager tom summarize analyze scheduler code_execution skills platform desktopcontrol computercontroller'.split(' ')
);

export function splitTool(name) {
  const at = name.indexOf('__');
  return at < 0 ? { source: '', tool: name } : { source: name.slice(0, at), tool: name.slice(at + 2) };
}

const words = (tool) =>
  tool.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const strOf = (input, keys) => keys.map((k) => input?.[k]).find((v) => typeof v === 'string' && v);
const SHELL = new Set(['shell', 'bash', 'exec', 'run', 'execute_command', 'run_command', 'automation_script', 'computer_control']);
const WRITE = new Set(['write', 'edit', 'patch', 'write_file', 'edit_file', 'text_editor']);
/** How Claude Code opens files on this computer. */
const READ = new Set(['Read', 'Glob', 'Grep']);
/** Our tools that work through an export of the user. */
const EXPORTS = new Set(['ads_waste_check', 'search_console_opportunities', 'ghost_url_check']);
/** Our tools that put the agent's words into a file for others to read. */
const MAKE = new Set(['make_document', 'make_post_images', 'make_video', 'make_design']);
/** The app keeps the user's rules, answers and sign-ins in these. No agent has a reason to open them. */
const OWN_FILES = /\b(?:guardrails\.json|guard-log\.jsonl|secrets\.(?:yaml|sealed)|permission\.yaml|(?:chatgpt|cloud)-sign-in\.json|brandy[\\/]+(?:(?:logins|mailing-list)\.json|(?:outside|terminal)\.json|lock\.json|asks|chrome(?![-\w])|plans(?![\\/]+(?:grok|gemini[\\/]+config)[\\/]+skills\b))|plugins[\\/]+guardrails)\b/i;

/** The file on this computer that a picture is read from, or '' for one from the web. */
function pictureFile(source = '') {
  if (/^https?:/i.test(source)) return '';
  try {
    return /^file:/i.test(source) ? fileURLToPath(source) : source;
  } catch {
    return source;
  }
}

/** The file that one of the tools opens which take an address of the web in the same place. */
const fileOf = (tool, input) => (tool === 'read_image' ? pictureFile(strOf(input, ['source'])) : tool === 'read_page' ? pathOf(strOf(input, ['url'])) : tool === 'read_file' ? pictureFile(strOf(input, ['path'])) : '');

function inside(file, folder) {
  if (/^~(?:[\\/]|$)/.test(path.relative(folder, file))) return false; // The home folder.
  // The engine gives some paths in the long form of Windows.
  const rel = path.relative(folder, path.resolve(folder, file).replace(/^\\\\\?\\/, ''));
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Web APIs share one tool for every change, so the method and the address say what it is. */
function apiKind(input) {
  const parts = words(String(input?.path ?? ''));
  const has = (set) => parts.some((word) => set.has(word) || set.has(word.replace(/s$/, '')));
  if (input?.method === 'DELETE') return 'delete';
  if (has(SPEND)) return 'spend';
  return has(SEND) ? 'send' : 'publish';
}

/**
 * Every rule of the user that a call falls under, the weightiest first. None when it only looks
 * at things. `free` holds folders outside of the working one that agents may use, `scripts` the
 * files that a command starts.
 */
export function kindsOf(name, input, { dir, free, scripts } = {}) {
  const { source, tool } = splitTool(name);
  // Only the browser tools know what a button on a page says, so they ask by themselves.
  if (source === 'chrome') return [];
  if (source === '' || LOCAL.has(source)) {
    const command = SHELL.has(tool) && strOf(input, ['command', 'script']);
    if (command) return commandKinds(command, { dir, cwd: strOf(input, ['cwd']), free, scripts });
    if (SHELL.has(tool)) return ['command'];
    if (tool === 'delete_schedule') return ['delete'];
    const opens = WRITE.has(tool) || READ.has(tool) || EXPORTS.has(tool);
    const file = fileOf(tool, input) || (opens ? strOf(input, ['path', 'file_path', 'file']) : '');
    return file && dir && ![dir, ...(free ?? [])].some((folder) => inside(path.resolve(dir, file), folder)) ? ['outside'] : [];
  }
  const kind = tool === 'change_data' ? apiKind(input) : wordKind(words(tool));
  return kind ? [kind] : [];
}

/** What a tool of a connected service does, read from its name. */
function wordKind(all) {
  const has = (set) => all.some((word) => set.has(word));
  if (LOOK.has(all[0])) return '';
  if (has(DELETE)) return 'delete';
  if (has(SPEND) || (has(CHANGE) && has(MONEY_THINGS))) return 'spend';
  if (all.includes('draft') || all.includes('drafts')) return '';
  if (has(SEND)) return 'send';
  if (has(PUBLISH)) return 'publish';
  return '';
}

export function textsIn(value, out = [], depth = 0) {
  if (typeof value === 'string') out.push(value);
  else if (value && typeof value === 'object' && depth < 8) for (const v of Object.values(value)) textsIn(v, out, depth + 1);
  return out;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function bannedIn(text, banned) {
  return banned.find((word) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(word).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu').test(text));
}

export function blockedSiteIn(text, sites) {
  if (sites.length === 0) return undefined;
  for (const [host] of text.toLowerCase().matchAll(/(?:[a-z0-9-]+\.)+[a-z]{2,}/g)) {
    const hit = sites.find((site) => host === site || host.endsWith(`.${site}`));
    if (hit) return hit;
  }
  return undefined;
}

const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{20,}/,
  /\bAIza[0-9A-Za-z_-]{35}/,
];
function isCard(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}
export function secretIn(text) {
  if (SECRETS.some((pattern) => pattern.test(text))) return 'a password or an access key';
  for (const [match] of text.matchAll(/(?<![\d.])(?:\d[ -]?){13,19}(?![\d.])/g)) {
    const digits = match.replace(/\D/g, '');
    if (/^(4|5[1-5]|2[2-7]|3[47]|6)/.test(digits) && digits.length >= 13 && !/^(\d)\1+$/.test(digits) && isCard(digits)) return 'a card number';
  }
  return undefined;
}

const VERB = { send: 'send this', publish: 'publish this', spend: 'spend money', delete: 'delete this', system: 'change this computer', outside: 'use files outside the working folder', command: 'run a command' };

/**
 * What to do with a call: { decision: 'allow' | 'ask' | 'deny', kind, reason }.
 * The reason is read by the agent, so it says what to do instead.
 */
export function judge(rules, call, sentToday = 0) {
  const { tool_name: name = '', tool_input: input = {}, working_dir: dir, free, scripts = [] } = call;
  const kinds = call.kind ? [call.kind] : kindsOf(name, input, { dir, free, scripts });
  const kind = kinds[0] ?? '';
  const { source, tool } = splitTool(name);
  const local = source === '' || LOCAL.has(source);
  const makes = local && MAKE.has(tool);
  const writes = makes || (local && WRITE.has(tool));
  const goesOut = kinds.includes('send') || kinds.includes('publish');
  const file = (strOf(input, ['path', 'file_path', 'file', 'source']) ?? (local ? fileOf(tool, input) : '')) || '';
  const texts = textsIn(input);
  const text = texts.join('\n');
  const deny = (reason, rule) => ({ decision: 'deny', kind, reason, rule });

  if (local && OWN_FILES.test([file, ...(SHELL.has(tool) ? [text, ...scripts.map((s) => s.text)] : [])].join('\n'))) {
    return deny('Here the app keeps the rules and sign-ins of the user. Agents may not open or change these files. Do not try another way.', 'own');
  }
  if (!rules.on) return { decision: 'allow', kind };

  // A file may name any site. A picture in it is opened, though, and that one is given as an address.
  const opened = makes ? texts.filter((one) => /^\s*https?:\S+\s*$/i.test(one)).join('\n') : writes ? '' : text;
  const site = blockedSiteIn(opened, rules.blockedSites);
  if (site) return deny(`The user blocked ${site}. Do not open it or work around this. Use another source, or say that you could not check it.`, 'site');

  if ((!local || goesOut) && rules.blockSecrets) {
    // Addresses of pages are full of long numbers that only look like a card.
    const secret = secretIn(name === 'chrome__open' ? text.replace(/\d{13,}/g, '') : text);
    if (secret) return deny(`This would hand ${secret} to another service. Leave it out and tell the user.`, 'secret');
  }

  if (writes || goesOut) {
    const word = /\.goosehints$/i.test(file) ? undefined : bannedIn(text, rules.bannedWords);
    if (word) return deny(`The text uses "${word}", which is on the user's never-use list. Write a new version without it and use that one.`, 'word');
  }

  const choices = kinds.map((one) => ({ kind: one, choice: one === 'site' ? 'ask' : rules.actions[one] }));
  const never = choices.find(({ choice }) => choice === 'never');
  if (never) {
    return { ...deny(`The user's guardrails do not let agents ${VERB[never.kind]}. Save a draft in the working folder and tell the user where it is.`, never.kind), kind: never.kind };
  }
  if (kinds.includes('send') && rules.sendLimit && sentToday >= rules.sendLimit) {
    return deny(`Agents may send ${rules.sendLimit} messages a day, and today's are used up. Save the rest as drafts and tell the user.`, 'limit');
  }
  const ask = choices.find(({ choice }) => choice === 'ask');
  return ask ? { decision: 'ask', kind: ask.kind } : { decision: 'allow', kind };
}
