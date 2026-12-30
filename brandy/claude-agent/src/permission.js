// The user's guardrails for the tools of Claude Code, which never pass through the engine.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { check } from '../../marketing-tools/src/guard-hook.js';
import { Trust } from './trust.js';

const LOOKS = new Set(['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill', 'Agent', 'Task', 'ToolSearch']);
const OURS = { Write: 'write', Edit: 'edit', MultiEdit: 'edit', Bash: 'shell', PowerShell: 'shell' };

export const toolName = (name) => OURS[name] ?? name.replace(/^mcp__/, '');

/** The names under a heading of the engine's permission file. */
export function namesUnder(yaml, heading) {
  const block = new RegExp(`^( *)${heading}:[^\\n]*\\n((?:\\1 *- .*\\n?)*)`, 'm').exec(yaml);
  return new Set([...(block?.[2] ?? '').matchAll(/- *["']?([^"'\n]+?)["']? *$/gm)].map(([, name]) => name));
}

function alwaysAllowed(configDir) {
  try {
    return namesUnder(readFileSync(path.join(configDir, 'permission.yaml'), 'utf8'), 'always_allow');
  } catch {
    return new Set();
  }
}

/** Tools of the user's claude.ai account. The user never connected them to this app. */
const FROM_ACCOUNT = /^mcp__claude_ai_/;

const say = (permissionDecision, permissionDecisionReason) => ({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
});

/** Answers "may this run?" before every tool call. No answer leaves it to Claude Code's own mode. */
export function permission(configDir, job, trust = new Trust(), openers = new Set()) {
  return async (input) => {
    const { tool_name: name, tool_input = {}, tool_use_id, cwd, permission_mode } = input;
    if (FROM_ACCOUNT.test(name)) return say('deny', 'This tool is not connected in Brandy Agents. The user can connect it under Tools.');
    if (openers.has(name)) return say('allow', 'Only shows the tools of a connected service');
    const known = toolName(name);
    const result = await check(
      { tool_name: known, tool_input, tool_call_id: tool_use_id, session_id: job.id, working_dir: job.folder || cwd },
      configDir
    );
    if (result.decision === 'deny') return say('deny', result.reason);
    const settled =
      result.asked || LOOKS.has(name) || alwaysAllowed(configDir).has(known) || trust.knows(tool_input.command);
    if (settled) return say('allow', 'Allowed in Brandy Agents');
    // In "Asks every time", Claude Code itself lets commands through that only look.
    const insist = permission_mode === 'default' && known === 'shell' && !trust.some;
    return insist ? say('ask', 'Brandy Agents asks every time') : {};
  };
}
