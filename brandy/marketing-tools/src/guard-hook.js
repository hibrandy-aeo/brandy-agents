// Run by the engine before every tool call, with the call as JSON on stdin. Exit 0 lets it
// through, exit 2 stops it and gives the agent the reason on stderr.
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { scriptsIn } from './commands.js';
import { judge, readRules, splitTool } from './rules.js';

const ASK_MINUTES = 15;
const POLL_MS = 250;
const MAX_SCRIPT_BYTES = 500_000;
const MAX_KEPT_BYTES = 50_000_000;
/** Where a file goes that an agent writes over, beside the new one. */
export const OLDER = 'Older versions';

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const today = () => new Date().toLocaleDateString('en-CA');
const fileName = (id) => String(id).replace(/[^\w-]/g, '_').slice(0, 120);

export function folders(configDir) {
  const root = path.join(configDir, 'brandy');
  return { root, asks: path.join(root, 'asks'), log: path.join(root, 'guard-log.jsonl') };
}

export function sentToday(log) {
  if (!existsSync(log)) return 0;
  return readFileSync(log, 'utf8')
    .split('\n')
    .filter((line) => line.includes('"kind":"send"') && line.includes(`"day":"${today()}"`) && line.includes('"decision":"allow"')).length;
}

const skillFolders = (configDir) => [
  path.join(configDir, 'skills'),
  path.join(configDir, 'brandy', 'plans', 'grok', 'skills'),
  path.join(configDir, 'brandy', 'plans', 'gemini', 'config', 'skills'),
  ...['.agents', '.claude'].map((name) => path.join(homedir(), name, 'skills')),
];
/** Claude Code keeps long results of its own tools here and reads them again. */
const scratchFolders = () => [path.join(homedir(), '.claude', 'projects'), tmpdir()];

/** The app keeps the logos of the brands and small pictures of finished work here, for every agent to look at. */
const studioFolders = (root) => ['logos', 'previews'].map((name) => path.join(root, 'studio', name));

/** What the user gave to the agents of this folder: linked folders, and files attached to a message. */
function givenPaths(root, dir) {
  const brands = readJson(path.join(root, 'brands.json'))?.brands ?? [];
  const projects = readJson(path.join(root, 'projects.json'))?.projects ?? [];
  const isHere = (place) => !!dir && path.resolve(place.dir) === path.resolve(dir);
  const project = projects.find(isHere);
  const brand = project ? (brands.find(({ id }) => id === project.brand) ?? brands[0]) : brands.find(isHere);
  // Work for a project may use the files of its brand.
  const own = project && brand ? [brand.dir] : [];
  return [...own, ...(project?.folders ?? []), ...(brand?.folders ?? []), ...(readJson(path.join(root, 'given.json')) ?? [])];
}

/** The scripts that a command starts. Those of a skill are left out: the user chose the skill. */
function scriptsOf(call, skills) {
  const { command, script, cwd } = call.tool_input ?? {};
  const from = path.resolve(call.working_dir ?? '.', typeof cwd === 'string' ? cwd : '.');
  return scriptsIn([command, script].filter((text) => typeof text === 'string').join('\n')).flatMap((name) => {
    const file = path.resolve(from, name);
    if (skills.some((folder) => file.startsWith(folder + path.sep))) return [];
    try {
      return statSync(file).size <= MAX_SCRIPT_BYTES ? [{ name, text: readFileSync(file, 'utf8') }] : [];
    } catch {
      return []; // Not there or not a file: the command itself will say so.
    }
  });
}

async function askUser(asks, call, kind, waitMs) {
  mkdirSync(asks, { recursive: true });
  const id = fileName(call.tool_call_id || `${call.session_id}-${process.pid}`);
  const ask = path.join(asks, `${id}.json`);
  const answer = path.join(asks, `${id}.answer`);
  rmSync(answer, { force: true });
  const until = Date.now() + waitMs;
  const { source, tool } = splitTool(call.tool_name);
  const body = { id, sessionId: call.session_id, source, tool, kind, input: call.tool_input ?? {}, workingDir: call.working_dir, at: new Date().toISOString(), until };
  writeFileSync(`${ask}.tmp`, JSON.stringify(body));
  renameSync(`${ask}.tmp`, ask);
  try {
    while (Date.now() < until) {
      if (existsSync(answer)) {
        const said = readFileSync(answer, 'utf8').trim();
        if (said) return said === 'allow' ? 'allow' : 'deny';
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    return 'late';
  } finally {
    rmSync(ask, { force: true });
    rmSync(answer, { force: true });
  }
}

const inRepository = (folder) => {
  const above = path.dirname(folder);
  return existsSync(path.join(folder, '.git')) || (above !== folder && inRepository(above));
};

/** An agent may pick a name that a file of the user has. The old file is kept, and never holds up the work. */
function keepOlder({ tool_name = '', tool_input: input = {}, working_dir: dir }) {
  const { source, tool } = splitTool(tool_name);
  const name = input?.file_path ?? input?.path;
  const text = input?.content ?? input?.file_text;
  if (!['', 'developer'].includes(source) || !['write', 'write_file'].includes(tool) || typeof name !== 'string') return;
  try {
    const file = path.resolve(dir ?? '.', name);
    const { base, dir: folder, name: stem, ext } = path.parse(file);
    const old = statSync(file);
    if (base.startsWith('.') || !old.isFile() || !old.size || old.size > MAX_KEPT_BYTES || path.basename(folder) === OLDER) return;
    // Copies between the sources of a program can end up in its build, and Git keeps older versions.
    if (readFileSync(file, 'utf8') === text || inRepository(folder)) return;
    const at = new Date(old.mtimeMs - old.mtime.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '.');
    mkdirSync(path.join(folder, OLDER), { recursive: true });
    const copy = path.join(folder, OLDER, `${stem} ${at}${ext}`);
    copyFileSync(file, copy);
    // With its own date it does not come first among the recent files.
    utimesSync(copy, old.atime, old.mtime);
  } catch {
    // Mostly there is no such file yet.
  }
}

export async function check(call, configDir, waitMs = ASK_MINUTES * 60_000) {
  const { root, asks, log } = folders(configDir);
  const rules = readRules(readJson(path.join(root, 'guardrails.json')));
  const skills = skillFolders(configDir);
  let result = judge(rules, { ...call, free: [...skills, ...scratchFolders(), ...studioFolders(root), ...givenPaths(root, call.working_dir)], scripts: scriptsOf(call, skills) }, rules.sendLimit ? sentToday(log) : 0);
  if (result.decision === 'ask') {
    const said = await askUser(asks, call, result.kind, waitMs);
    result =
      said === 'allow'
        ? { ...result, decision: 'allow', asked: true }
        : {
            ...result,
            decision: 'deny',
            asked: true,
            reason:
              said === 'late'
                ? 'The user was not there to say yes. Save a draft in the working folder, say what is waiting, and stop.'
                : 'The user said no to this step. Do not try it again. Ask what they want changed.',
          };
  }
  if (result.decision === 'allow') keepOlder(call);
  if (result.kind || result.decision === 'deny') {
    const { source, tool } = splitTool(call.tool_name ?? '');
    const entry = { at: new Date().toISOString(), day: today(), sessionId: call.session_id, source, tool, kind: result.kind, rule: result.rule, decision: result.decision, asked: !!result.asked, reason: result.reason };
    mkdirSync(root, { recursive: true });
    appendFileSync(log, `${JSON.stringify(entry)}\n`);
  }
  return result;
}

export async function runGuard(configDir = process.env.BRANDY_CONFIG_DIR) {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  if (!configDir) throw new Error('BRANDY_CONFIG_DIR is missing.');
  const result = await check(JSON.parse(text), configDir);
  if (result.decision !== 'deny') return 0;
  // The engine puts its own full stop behind this.
  process.stderr.write(result.reason.replace(/\.$/, ''));
  return 2;
}
