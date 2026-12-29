// What is different between the programs that work on a plan of the user: how they start, what they
// call their tools, and where they look for our check that runs before every tool call.
import { chmodSync } from 'node:fs';
import path from 'node:path';
import { writeIfNew } from './place.js';

const HOOK_SECONDS = 16 * 60;

/** `free` tools only keep the agent's own list or look something up. What is in no list is refused. */
const free = (name) => () => ({ name, free: true });
const file = (name, key) => (input) => ({ name, input: { file_path: input[key], ...(input.Content !== undefined && { content: input.Content }), ...(input.content !== undefined && { content: input.content }) } });
const command = (key, background) => (input) => ({ name: 'Bash', input: { command: input[key] }, background: !!input[background] });

const GROK_TOOLS = {
  run_terminal_command: command('command', 'is_background'),
  read_file: file('Read', 'target_file'),
  write: file('Write', 'file_path'),
  search_replace: (input) => ({ name: 'Edit', input: { file_path: input.file_path, new_string: input.new_string } }),
  list_dir: (input) => ({ name: 'Glob', input: { path: input.target_directory } }),
  grep: (input) => ({ name: 'Grep', input: { path: input.path, pattern: input.pattern } }),
  web_search: (input) => ({ name: 'WebSearch', input }),
  image_gen: (input) => ({ name: 'image_gen', input }),
  image_edit: (input) => ({ name: 'image_edit', input }),
  todo_write: free('todo'),
  update_goal: free('todo'),
  search_tool: free('search_available_extensions'),
  get_command_or_subagent_output: free('shell'),
  wait_commands_or_subagents: free('shell'),
  kill_command_or_subagent: free('shell'),
};

const GEMINI_TOOLS = {
  run_command: command('CommandLine', 'IsDaemon'),
  read_file: file('Read', 'Path'),
  write_file: file('Write', 'Path'),
  edit_file: (input) => ({ name: 'Edit', input: { file_path: input.Path, new_string: [input.Replacement, input.Edits && JSON.stringify(input.Edits)].filter(Boolean).join('\n') } }),
  search_web: (input) => ({ name: 'WebSearch', input }),
  call_mcp_tool: ({ ServerName, ToolName, Arguments }) => ({ name: `mcp__${ServerName}__${ToolName}`, input: typeof Arguments === 'string' ? JSON.parse(Arguments) : Arguments }),
  update_steps: free('todo'),
  manage_task: free('shell'),
  list_resources: free('search_available_extensions'),
  read_resource: free('search_available_extensions'),
};

const TOOLS_HERE = `- Save files in the working folder.
- In marketing you find page_seo_check, site_crawl and ai_readiness_check for websites; search_console_opportunities, ads_waste_check and ghost_url_check for exported files; find_public_contacts for outreach; check_post for texts near a limit; make_post_images, make_video, make_design, make_document and brand_look for what people look at; offer_connection for a service that is missing; save_skill and save_agent.
- Guides are your skills. When a guide covers a big task, read it first and work by it. For a small task, start right away. A cold email is never small: read cold-outreach first.
- Work alone in this chat: run nothing in the background, and start no other agents by yourself.`;

export const VENDORS = {
  grok: {
    tools: GROK_TOOLS,
    here: `# Your tools here

- Tools of this app are named server__tool, for example marketing__read_page. Look all of them up that you need with one search_tool call, then call each with use_tool and its input in tool_input.
${TOOLS_HERE}`,
    args: (home, { search }) => ['--no-auto-update', ...(search ? [] : ['--disable-web-search']), 'agent', '--no-leader', 'stdio'],
    env: (home) => ({
      GROK_HOME: home,
      GROK_SUBAGENTS: '0',
      GROK_WORKFLOWS: '0',
      GROK_FEEDBACK_ENABLED: '0',
      GROK_TELEMETRY_ENABLED: '0',
      GROK_MEMORY: '0',
      GROK_CLAUDE_MCPS_ENABLED: '0',
      GROK_CLAUDE_SKILLS_ENABLED: '0',
      GROK_CLAUDE_HOOKS_ENABLED: '0',
    }),
    skills: (home) => path.join(home, 'skills'),
    prepare(home, { program, userHome }) {
      const ignore = ['.agents', '.claude', '.cursor'].map((name) => path.join(userHome, name, 'skills'));
      writeIfNew(path.join(home, 'config.toml'), `[skills]\nignore = ${JSON.stringify(ignore)}\n`);
      const hook = { type: 'command', command: program.file, args: [...program.args, 'plan-guard', 'grok'], timeout: HOOK_SECONDS, failClosed: true };
      writeIfNew(path.join(home, 'hooks', 'brandy.json'), JSON.stringify({ hooks: { PreToolUse: [{ hooks: [hook] }] } }));
    },
    opening: (text) => ({ systemPromptOverride: text }),
    signIn: (methods, method = 'cached_token') => methods.includes(method) && { methodId: method, _meta: { headless: true } },
    /** The model is told that tools are missing when it is asked before they are there. */
    ready: ({ method }) => method === '_x.ai/mcp_initialized',
    call: ({ toolName, toolInput, toolUseId }) =>
      toolName?.includes('__')
        ? { id: toolUseId, tool: null, name: `mcp__${toolName}`, input: toolInput?.tool_input, unclear: !toolInput?.tool_input }
        : { id: toolUseId, tool: toolName, input: toolInput },
    answer: ({ decision, reason }) => ({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
    }),
    /** The name and input of a call as the program shows it. */
    shown: (update) => {
      const name = update._meta?.['x.ai/tool']?.name ?? update.title;
      return name === 'use_tool'
        ? { name: `mcp__${update.rawInput?.tool_name}`, input: update.rawInput?.tool_input }
        : { tool: name, input: update.rawInput };
    },
  },
  gemini: {
    tools: GEMINI_TOOLS,
    here: `# Your work here

You work in Brandy Agents, an app for marketing, and not in a code editor. What follows wins over what was said before about code, plans, artifacts and other agents.

- Tools of this app are called with call_mcp_tool: a guide that names marketing__read_page means ServerName marketing and ToolName read_page.
${TOOLS_HERE}`,
    args: (home) => ['acp', '--process-per-session', '--disable-telemetry', '--gemini-dir', home],
    env: () => ({}),
    skills: (home) => path.join(home, 'config', 'skills'),
    prepare(home, { program }) {
      const windows = process.platform === 'win32';
      const line = [program.file, ...program.args].map((part) => `"${part}"`).join(' ');
      const script = path.join(home, 'config', windows ? 'guard.cmd' : 'guard.sh');
      writeIfNew(script, windows ? `@${line} plan-guard gemini\r\n` : `#!/bin/sh\nexec ${line} plan-guard gemini\n`);
      if (!windows) chmodSync(script, 0o755);
      const hook = { type: 'command', command: windows ? '.\\guard.cmd' : './guard.sh', timeout: HOOK_SECONDS };
      writeIfNew(path.join(home, 'config', 'hooks.json'), JSON.stringify({ brandy: { PreToolUse: [{ matcher: '*', hooks: [hook] }] } }));
    },
    opening: (text) => ({ antigravity: { systemPrompt: { append: text } } }),
    signIn: (methods, method = 'oauth-personal') => ({ methodId: method }),
    ready: null,
    call: ({ toolCall }) => ({ id: toolCall.id, tool: toolCall.name, input: toolCall.args }),
    answer: ({ decision, reason }) => ({ decision: decision === 'ask' ? 'force_ask' : decision, reason }),
    shown: (update) => ({ tool: update.name, input: update.args ?? update.rawInput }),
  },
};

/** A call in the names of Claude Code, which our guardrails and the app know. Null when it is refused. */
export function translated(vendor, { tool, name, input }) {
  if (name) return { name, input: input ?? {} };
  const known = Object.hasOwn(vendor.tools, tool) && vendor.tools[tool](input ?? {});
  return known ? { input: input ?? {}, ...known } : null;
}
