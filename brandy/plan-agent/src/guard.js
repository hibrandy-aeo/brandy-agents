// The user's guardrails for programs that run their own tools. They start this before every tool
// call and take its answer. It runs apart from the program that speaks with the engine, so the two
// share a folder: which chat this is, what the user always allows, and which calls are settled.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { permission } from '../../claude-agent/src/permission.js';
import { isOff } from '../../marketing-tools/src/search.js';
import { translated, VENDORS } from './vendors.js';

export const trustedFile = (dir) => path.join(dir, 'trusted.json');
export const settledFile = (dir, id) => path.join(dir, 'settled', String(id).replace(/[^\w-]/g, '_'));
/** What "Always allow" stands for: this very command, or this tool. */
export const trustKey = ({ name, input }) => (name === 'Bash' ? `Bash ${input.command}` : name);

export function trusted(dir) {
  return existsSync(trustedFile(dir)) ? JSON.parse(readFileSync(trustedFile(dir), 'utf8')) : [];
}

const deny = (reason) => ({ decision: 'deny', reason });
const NO_TRUST = { knows: () => false, some: false };

export async function decide(kind, asked, { configDir, dir }) {
  const vendor = VENDORS[kind];
  const call = vendor.call(asked);
  if (call.unclear) return deny('Pass the input of the tool directly in tool_input.');
  const known = translated(vendor, call);
  if (!known) return deny('This tool is not there in Brandy Agents. Use the other tools you have.');
  if (known.background) return deny('Nothing may go on in the background here. Run the command normally and wait for it.');
  if (known.name === 'WebSearch' && isOff(configDir)) return deny('Web search is off. The user can turn it on in Brandy Agents.');
  const settle = () => {
    mkdirSync(path.join(dir, 'settled'), { recursive: true });
    writeFileSync(settledFile(dir, call.id), '');
    return { decision: 'allow', reason: 'Allowed in Brandy Agents' };
  };
  if (known.free) return settle();
  const job = { id: readFileSync(path.join(dir, 'job'), 'utf8'), folder: readFileSync(path.join(dir, 'folder'), 'utf8') };
  const { hookSpecificOutput: said } = await permission(configDir, job, NO_TRUST)({
    tool_name: known.name,
    tool_input: known.input,
    tool_use_id: call.id,
    permission_mode: 'default',
  });
  if (said?.permissionDecision === 'deny') return deny(said.permissionDecisionReason);
  if (said?.permissionDecision === 'allow' || trusted(dir).includes(trustKey(known))) return settle();
  return { decision: 'ask', reason: 'Brandy Agents asks first' };
}

export async function runPlanGuard(kind, env = process.env) {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  // Some of these programs go on when the check itself fails, so a failure has to be an answer too.
  const result = await decide(kind, JSON.parse(text), { configDir: env.BRANDY_CONFIG_DIR, dir: env.BRANDY_PLAN_DIR }).catch(
    (error) => deny(`The guardrails of Brandy Agents could not check this step: ${error.message}`)
  );
  process.stdout.write(JSON.stringify(VENDORS[kind].answer(result)));
}
