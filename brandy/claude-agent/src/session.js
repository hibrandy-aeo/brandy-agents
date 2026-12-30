// Adds to each request of the engine what Claude Code needs to work as an agent of this app.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isOff } from '../../marketing-tools/src/search.js';
import { addedPlugins, Chats, serverKey } from './chats.js';
import { instructions, LEADS_HERE } from './instructions.js';
import { permission } from './permission.js';
import { slimPlugin } from './slim.js';
import { Trust } from './trust.js';

const OPENS = new Set(['session/new', 'session/load', 'session/resume', 'session/fork']);
const HOOK_SECONDS = 16 * 60;

/**
 * Only these of Claude Code's own tools. It updates itself, and each new tool would otherwise join every
 * request. What is missing has a better place in the app, or makes no sense without a terminal.
 */
const BUILT_IN = [
  'Agent', 'Bash', 'PowerShell', 'Edit', 'Glob', 'Grep', 'Read', 'Skill', 'ToolSearch', 'WebFetch', 'Write',
];

/** The main chat answers and hands out work. Files are made in the threads, as with the engine's own models. */
const FOR_LEAD = ['Read', 'Skill', 'ToolSearch', 'WebFetch'];

const QUIET = {
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  CLAUDE_CODE_DISABLE_BUNDLED_SKILLS: '1',
  CLAUDE_CODE_DISABLE_ARTIFACT: '1',
  CLAUDE_CODE_DISABLE_CRON: '1',
  CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1',
  CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: '1',
  CLAUDE_CODE_DISABLE_TERMINAL_TITLE: '1',
  // Only the agents of this app are left.
  CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS: '1',
  // The app shows what comes before the end of a turn, so nothing may go on after it.
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
  CLAUDE_CODE_FORK_SUBAGENT: '0',
  // Older models would get three times as much text about the same tools.
  CLAUDE_CODE_SIMPLE_SYSTEM_PROMPT: '1',
  // Tools the user connected on claude.ai were never offered to this app, and fill every request.
  ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
  // A tool that asks the user waits as long as the user does.
  CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0',
};

/** On Windows Claude Code brings two shells that do the same. Without Git Bash it needs its PowerShell. */
export function oneShell(platform = process.platform, env = process.env, exists = existsSync) {
  if (platform !== 'win32' || env.CLAUDE_CODE_USE_POWERSHELL_TOOL) return {};
  const bash = [
    env.CLAUDE_CODE_GIT_BASH_PATH,
    env.ProgramFiles && path.win32.join(env.ProgramFiles, 'Git', 'bin', 'bash.exe'),
    env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Git', 'bin', 'bash.exe'),
  ];
  return bash.some((file) => file && exists(file)) ? { CLAUDE_CODE_USE_POWERSHELL_TOOL: '0' } : {};
}

/** Claude Code only looks into a folder that carries its own kind of manifest. */
function asPlugin(folder, about) {
  const manifest = path.join(folder, '.claude-plugin');
  mkdirSync(manifest, { recursive: true });
  writeFileSync(path.join(manifest, 'plugin.json'), JSON.stringify(about));
  return { type: 'local', path: folder };
}

export class Sessions extends Chats {
  trust = new Trust();
  chat = randomUUID();
  /** They only turn on the tools of a connected service. Only the app itself answers them. */
  openers = new Set();

  prepare(message) {
    if (OPENS.has(message?.method)) return { ...message, params: this.opening(message.params) };
    if (message?.method === 'session/prompt') return { ...message, params: this.asking(message.params) };
    return message;
  }

  opening(params) {
    const { configDir } = this;
    this.job.folder = params.cwd;
    const servers = params.mcpServers ?? [];
    // Claude searches better itself, and only when the user has web search on.
    const isSearch = (server) => this.jobOf(server) === 'search';
    const search = servers.some(isSearch) && !isOff(configDir);
    const leads = servers.some((server) => this.jobOf(server) === 'threads');
    const own = leads ? FOR_LEAD : BUILT_IN;
    const here = leads ? LEADS_HERE : undefined;
    return {
      ...params,
      mcpServers: servers
        .filter((server) => !isSearch(server))
        .map((server) => ({ ...this.placed(server, params.cwd), name: serverKey(server.name) })),
      systemPrompt: { mode: 'override', content: [{ type: 'text', text: instructions(configDir, params.cwd, here) }] },
      _meta: {
        ...params._meta,
        claudeCode: {
          options: {
            settingSources: [],
            // Without a name, each session costs one more request that makes one up.
            title: 'Brandy Agents',
            plugins: [
              asPlugin(configDir, { name: 'brandy', description: 'Guides and agents of Brandy Agents' }),
              ...addedPlugins(configDir).map(({ folder, about }) => asPlugin(folder, about)),
              slimPlugin(this.dir),
            ],
            tools: search ? [...own, 'WebSearch'] : own,
            env: { ...QUIET, ...oneShell() },
            // It stays when all other bundled skills are off, and is about Claude Code itself.
            settings: { skillOverrides: { 'plugin-authoring': 'off' } },
            hooks: {
              PreToolUse: [
                { hooks: [permission(configDir, this.job, this.trust, this.openers)], timeout: HOOK_SECONDS, onFailure: 'block' },
              ],
              SessionStart: [{ matcher: 'compact', hooks: [this.role.sayAfterSummary] }],
            },
          },
        },
      },
    };
  }

  /** Claude Code hears when a list of tools changes, so the app may show those of a service once they are needed. */
  reached(server) {
    const way = super.reached(server);
    if (way === server) return way;
    this.openers.add(`mcp__${serverKey(server.name)}__open_tools`);
    return { ...way, url: `${way.url}&chat=${this.chat}` };
  }

  asking(params) {
    const prompt = super.asking(params);
    // Claude Code only knows a command when nothing else comes with it.
    const command = prompt.find((block) => block.type === 'text' && block.text.trim() === '/compact');
    return { ...params, prompt: command ? [command] : prompt };
  }
}
