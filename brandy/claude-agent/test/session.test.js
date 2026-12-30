import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { placesFrom } from '../src/chats.js';
import { plainPrompt } from '../src/instructions.js';
import { namesUnder, permission, toolName } from '../src/permission.js';
import { oneShell, Sessions } from '../src/session.js';
import { slimPlugin } from '../src/slim.js';
import { Trust } from '../src/trust.js';

const seed = path.join(import.meta.dirname, '../../seed');

function setUp({ guardrails = {} } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'claude-agent-'));
  const [config, work] = ['config', 'work'].map((name) => path.join(root, name));
  mkdirSync(path.join(config, 'brandy'), { recursive: true });
  mkdirSync(work);
  writeFileSync(path.join(config, 'brandy', 'guardrails.json'), JSON.stringify(guardrails));
  writeFileSync(path.join(config, 'permission.yaml'), readFileSync(path.join(seed, 'permission.yaml')));
  writeFileSync(path.join(config, '.goosehints'), 'Never say cheap.');
  writeFileSync(path.join(work, '.goosehints'), 'The brand sells tea.');
  return { config, work };
}

test('the plain prompt keeps the rules and leaves out the template', () => {
  const text = plainPrompt(readFileSync(path.join(seed, 'prompts/system.md'), 'utf8'));
  assert.match(text, /You are Brandy/);
  assert.match(text, /Never refuse a job/);
  assert.match(text, /# Safety/);
  assert.match(text, /# Format/);
  assert.doesNotMatch(text, /\{[%{]|# Your tools\n/);
});

test('Claude hears nothing about tools that only the engine has', () => {
  const text = plainPrompt(readFileSync(path.join(seed, 'prompts/system.md'), 'utf8'));
  assert.doesNotMatch(text, /load_skill|enable_tools|delegate|\{#|#\}/);
  assert.match(text, /Finish the job/);
});

test('a request carries only what a marketing job can use', () => {
  const { config, work } = setUp();
  const sessions = new Sessions(config);
  const { options } = sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers: [] } }).params._meta.claudeCode;
  assert.deepEqual(options.tools, ['Agent', 'Bash', 'PowerShell', 'Edit', 'Glob', 'Grep', 'Read', 'Skill', 'ToolSearch', 'WebFetch', 'Write']);
  assert.equal(options.env.CLAUDE_CODE_SIMPLE_SYSTEM_PROMPT, '1');
  assert.equal(options.env.CLAUDE_CODE_FORK_SUBAGENT, '0');
  sessions.close();
});

test('the main chat leads, so it carries no tools for making files', () => {
  const { config, work } = setUp();
  const sessions = new Sessions(config);
  const threads = { name: 'threads', command: 'brandy-tools', args: ['threads'], env: [] };
  const { params } = sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers: [threads] } });
  assert.deepEqual(params._meta.claudeCode.options.tools, ['Read', 'Skill', 'ToolSearch', 'WebFetch']);
  const { text } = params.systemPrompt.content[0];
  assert.match(text, /Name them in "guides"/);
  assert.doesNotMatch(text, /Your team is behind the Agent tool/);
  sessions.close();
});

test('a specialist answers in the same turn, because the app shows nothing that comes later', () => {
  const { config, work } = setUp();
  const sessions = new Sessions(config);
  const { options } = sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers: [] } }).params._meta.claudeCode;
  assert.equal(options.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS, '1');
  sessions.close();
});

test('on Windows one shell is enough, but Claude never ends up without any', () => {
  const bash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  const env = { ProgramFiles: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' };
  assert.deepEqual(oneShell('win32', env, (file) => file === bash), { CLAUDE_CODE_USE_POWERSHELL_TOOL: '0' });
  assert.deepEqual(oneShell('win32', env, () => false), {});
  assert.deepEqual(oneShell('win32', { ...env, CLAUDE_CODE_GIT_BASH_PATH: 'D:\\bash.exe' }, (file) => file === 'D:\\bash.exe'), { CLAUDE_CODE_USE_POWERSHELL_TOOL: '0' });
  assert.deepEqual(oneShell('win32', { ...env, CLAUDE_CODE_USE_POWERSHELL_TOOL: '1' }, () => true), {});
  assert.deepEqual(oneShell('darwin', {}, () => true), {});
});

test('a session opens with the rules, the brand, the guides and the guard', () => {
  const { config, work } = setUp();
  const sessions = new Sessions(config);
  const { params } = sessions.prepare({
    method: 'session/new',
    params: {
      cwd: work,
      mcpServers: [
        { name: 'Marketing', command: '/app/bin/brandy-tools', args: [], env: [] },
        { name: 'Google Ads (EU)', command: 'npx', args: [], env: [] },
      ],
    },
  });
  assert.equal(params.systemPrompt.mode, 'override');
  assert.match(params.systemPrompt.content[0].text, /Never say cheap[\s\S]*The brand sells tea/);
  const { options } = params._meta.claudeCode;
  assert.deepEqual(options.settingSources, []);
  assert.equal(options.title, 'Brandy Agents');
  assert.deepEqual(options.plugins, [{ type: 'local', path: config }, { type: 'local', path: path.join(sessions.dir, 'slim') }]);
  assert.equal(options.env.ENABLE_CLAUDEAI_MCP_SERVERS, 'false');
  assert.equal(options.hooks.PreToolUse[0].onFailure, 'block');
  const [ours, other] = params.mcpServers;
  assert.deepEqual(ours.env.map(({ name }) => name), ['BRANDY_JOB_FILE', 'BRANDY_CONFIG_DIR']);
  assert.deepEqual(other.env, []);
  // The permission file and the guardrails use the engine's names.
  assert.deepEqual([ours.name, other.name], ['marketing', 'googleads_eu_']);
  sessions.close();
});

test('Claude gets the skills of the plugins that were added in the app', () => {
  const { config, work } = setUp();
  const plugins = path.join(config, '..', '.agents', 'plugins');
  const add = (name, folder) => {
    mkdirSync(path.join(plugins, name, folder), { recursive: true });
    writeFileSync(path.join(plugins, name, 'plugin.json'), JSON.stringify({ name, version: '1.0.0', description: 'Tea' }));
  };
  add('guardrails', 'hooks');
  add('tea-kit', 'skills');
  const sessions = new Sessions(config);
  const { params } = sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers: [] } });
  const kit = path.join(plugins, 'tea-kit');
  assert.deepEqual(params._meta.claudeCode.options.plugins.slice(1, -1), [{ type: 'local', path: kit }]);
  assert.deepEqual(JSON.parse(readFileSync(path.join(kit, '.claude-plugin', 'plugin.json'), 'utf8')), { name: 'tea-kit', description: 'Tea' });
  sessions.close();
});

test('Claude searches itself, but only when web search is on', () => {
  const { config, work } = setUp();
  const sessions = new Sessions(config);
  const search = { name: 'search', command: 'brandy-tools', args: ['search'], env: [] };
  const open = (mcpServers) => sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers } }).params;
  const searches = (params) => params._meta.claudeCode.options.tools.includes('WebSearch');
  assert.deepEqual(open([search]).mcpServers, []);
  assert.equal(searches(open([search])), true);
  assert.equal(searches(open([{ type: 'http', name: 'search', url: '${BRANDY_TOOLS_URL}/search', headers: [] }])), true);
  assert.equal(searches(open([])), false);
  writeFileSync(path.join(config, 'config.yaml'), 'extensions:\n  search:\n    enabled: false\n');
  assert.equal(searches(open([search])), false);
  sessions.close();
});

test('our own tools come from the one program for all chats, which hears whose chat it is', () => {
  const { config, work } = setUp();
  const sessions = new Sessions(config, { url: 'http://127.0.0.1:4321', key: 'secret' });
  const open = (mcpServers) => sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers } }).params.mcpServers;
  const place = new URLSearchParams({ folder: work, job_file: sessions.jobFile });
  const at = (job) => ({
    type: 'http',
    name: job,
    url: `http://127.0.0.1:4321/${job}?${place}`,
    headers: [{ name: 'Authorization', value: 'Bearer secret' }],
  });
  const program = { name: 'marketing', command: '/app/bin/brandy-tools', args: [], env: [] };
  const kept = { type: 'http', name: 'Memory', url: '${BRANDY_TOOLS_URL}/memory?folder=x', headers: [] };
  const filled = { type: 'http', name: 'lead', url: 'http://127.0.0.1:4321/lead', headers: [] };
  assert.deepEqual(open([program, kept, filled]), [at('marketing'), at('memory'), at('lead')]);
  // A service of the user stays as it is, and so does a program of ours that only one chat has.
  const other = { type: 'http', name: 'notion', url: 'https://mcp.notion.com/mcp', headers: [] };
  const api = { name: 'crm', command: 'brandy-tools', args: ['api', 'crm'], env: [] };
  const [same, own] = open([other, api]);
  assert.deepEqual(same, other);
  assert.equal(own.command, 'brandy-tools');
  sessions.close();
});

test('the way to a connected tool leads through the app, which signs in there', () => {
  const { config, work } = setUp();
  const [shared, services] = placesFrom({ BRANDY_TOOLS_SERVICES_URL: 'http://127.0.0.1:99/connected/', BRANDY_TOOLS_SERVICES_KEY: 'k' });
  const sessions = new Sessions(config, shared, services);
  const open = (server) => sessions.prepare({ method: 'session/new', params: { cwd: work, mcpServers: [server] } }).params.mcpServers[0];
  const tool = { type: 'http', name: 'My Tool', url: 'https://tool.test/mcp', headers: [] };
  assert.deepEqual(open(tool), {
    type: 'http',
    name: 'mytool',
    url: `http://127.0.0.1:99/connected/My%20Tool?to=https%3A%2F%2Ftool.test%2Fmcp&chat=${sessions.chat}`,
    headers: [{ name: 'Authorization', value: 'Bearer k' }],
  });
  const withKey = { ...tool, name: 'crm', headers: [{ name: 'Authorization', value: 'Bearer own' }] };
  assert.deepEqual(open(withKey), withKey);
  // Turning on its tools needs no question, but only where the app is the one that answers.
  assert.deepEqual([...sessions.openers], ['mcp__mytool__open_tools']);
  sessions.close();
});

test('the rare tools wait until Claude looks for them, and web search does not', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'slim-'));
  const plugin = slimPlugin(dir);
  const { modules } = JSON.parse(readFileSync(path.join(plugin.path, 'hooks', 'hooks.json'), 'utf8'));
  writeFileSync(path.join(plugin.path, 'package.json'), '{"type":"module"}');
  const { register } = await import(pathToFileURL(path.join(plugin.path, 'hooks', modules[0])));
  const told = {};
  const ask = async (_event, { tool }, hook) => {
    told[tool] = await hook({}, { tool }, async () => ({ description: 'Pages of text', isDeferred: tool === 'WebSearch' }));
  };
  const asked = [];
  register((...args) => asked.push(ask(...args)));
  await Promise.all(asked);
  assert.deepEqual(Object.keys(told).filter((tool) => told[tool].isDeferred), ['Bash', 'PowerShell', 'Grep']);
  assert.equal(told.WebSearch.isDeferred, false);
  assert.equal(told.Bash.description, 'Pages of text');
  assert.match(told.Agent.description, /^Hands a separate part/);
});

test('the mark of the job is taken out of the message', () => {
  const { config } = setUp();
  const sessions = new Sessions(config);
  const text = (value) => ({ type: 'text', text: value });
  const { params } = sessions.prepare({
    method: 'session/prompt',
    params: { sessionId: 'x', prompt: [text('<brandy-job id="20261228_7"/>'), text('Hello')] },
  });
  assert.deepEqual(params.prompt, [text('Hello')]);
  assert.equal(sessions.job.id, '20261228_7');
  assert.equal(readFileSync(sessions.jobFile, 'utf8'), '20261228_7');
  sessions.close();
});

test('other messages pass unchanged', () => {
  const sessions = new Sessions(setUp().config);
  const message = { method: 'session/cancel', params: { sessionId: 'x' } };
  assert.equal(sessions.prepare(message), message);
  sessions.close();
});

test('names under a heading of the permission file', () => {
  const yaml = 'user:\n  always_allow:\n    - a__b\n    - "c"\n  ask_before:\n    - d\n  never_allow: []\n';
  assert.deepEqual([...namesUnder(yaml, 'always_allow')], ['a__b', 'c']);
  assert.deepEqual([...namesUnder(yaml, 'ask_before')], ['d']);
  assert.deepEqual([...namesUnder(yaml, 'never_allow')], []);
});

test('tools of Claude Code go by the names that the guardrails know', () => {
  assert.equal(toolName('mcp__marketing__read_page'), 'marketing__read_page');
  assert.equal(toolName('Write'), 'write');
  assert.equal(toolName('PowerShell'), 'shell');
});

test('the guardrails decide before Claude Code does', async () => {
  const { config, work } = setUp({ guardrails: { actions: { send: 'never' }, bannedWords: ['cheap'] } });
  const may = permission(config, { id: 'job', folder: work });
  const decision = async (tool_name, tool_input = {}) =>
    (await may({ tool_name, tool_input, tool_use_id: 'x', cwd: work })).hookSpecificOutput?.permissionDecision;
  assert.equal(await decision('mcp__gmail__send_email', { to: 'a@example.com' }), 'deny');
  assert.equal(await decision('Write', { file_path: path.join(work, 'a.md'), content: 'cheap tea' }), 'deny');
  assert.equal(await decision('mcp__marketing__read_page', { url: 'https://example.com' }), 'allow');
  assert.equal(await decision('WebSearch', { query: 'tea' }), 'allow');
  assert.equal(await decision('mcp__gmail__list_labels'), undefined);
  assert.equal(await decision('mcp__claude_ai_Gmail__list_labels'), 'deny');
});

test('"Asks every time" also asks before commands that Claude Code finds harmless', async () => {
  const { config, work } = setUp();
  const may = permission(config, { id: 'job', folder: work });
  const decision = async (permission_mode, tool_name, tool_input) =>
    (await may({ permission_mode, tool_name, tool_input, tool_use_id: 'x', cwd: work })).hookSpecificOutput?.permissionDecision;
  assert.equal(await decision('default', 'Bash', { command: 'ls' }), 'ask');
  assert.equal(await decision('default', 'Read', { file_path: path.join(work, 'a.md') }), 'allow');
  assert.equal(await decision('acceptEdits', 'Bash', { command: 'ls' }), undefined);
  assert.equal(await decision('bypassPermissions', 'Bash', { command: 'ls' }), undefined);
});

test('"Always allow" holds for a command in this chat', async () => {
  const { config, work } = setUp();
  const trust = new Trust();
  const may = permission(config, { id: 'job', folder: work }, trust);
  const decision = async (command) =>
    (await may({ permission_mode: 'default', tool_name: 'Bash', tool_input: { command }, tool_use_id: 'x', cwd: work }))
      .hookSpecificOutput?.permissionDecision;
  const question = {
    id: 3,
    method: 'session/request_permission',
    params: { toolCall: { rawInput: { command: 'npm test' } }, options: [{ optionId: 'allow-once', kind: 'allow_once' }] },
  };
  const answer = (optionId) => ({ id: 3, result: { outcome: { outcome: 'selected', optionId } } });

  trust.offer(question);
  assert.deepEqual(trust.hear(answer('allow-once')), answer('allow-once'));
  assert.equal(await decision('npm test'), 'ask');

  const { optionId } = trust.offer(question).params.options.find(({ kind }) => kind === 'allow_always');
  assert.deepEqual(trust.hear(answer(optionId)), answer('allow-once'));
  assert.equal(await decision('npm test'), 'allow');
  // Another command is Claude Code's to judge, and it offers "always" itself.
  assert.equal(await decision('npm run build'), undefined);
});

test('Claude hears once what a chat is for, and again when a summary took it away', async () => {
  const { config, work } = setUp();
  const role = '# Your role in this chat\n\nYou are the Content Writer.';
  const say = (sessions, sessionId, text) =>
    sessions
      .prepare({ method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text }, { type: 'text', text: 'Hi' }] } })
      .params.prompt.map((block) => block.text);
  const first = new Sessions(config);
  assert.deepEqual(say(first, 's1', role), [role, 'Hi']);
  assert.deepEqual(say(first, 's1', role), ['Hi']);
  first.close();

  const later = new Sessions(config);
  assert.deepEqual(say(later, 's1', role), ['Hi']);
  assert.deepEqual(say(later, 's2', role), [role, 'Hi']);
  assert.deepEqual(say(later, 's1', `${role} Be brief.`), [`${role} Be brief.`, 'Hi']);

  const { options } = later.prepare({ method: 'session/load', params: { cwd: work, mcpServers: [] } }).params._meta.claudeCode;
  const [{ matcher, hooks }] = options.hooks.SessionStart;
  assert.equal(matcher, 'compact');
  assert.equal((await hooks[0]({ session_id: 's1' })).hookSpecificOutput.additionalContext, `${role} Be brief.`);
  assert.deepEqual(await hooks[0]({ session_id: 'unknown' }), {});
  later.close();
});

test('the command to sum up travels alone, or Claude takes it for a message', () => {
  const { config } = setUp();
  const sessions = new Sessions(config);
  const text = (value) => ({ type: 'text', text: value });
  const { params } = sessions.prepare({
    method: 'session/prompt',
    params: {
      prompt: [
        text('<brandy-job id="20261229_1"/>\nA note for the agent.'),
        text('/compact'),
        text('<turn-context>\n<current-time>now</current-time>\n</turn-context>'),
      ],
    },
  });
  assert.deepEqual(params.prompt, [text('/compact')]);
  sessions.close();
});

test('turning on the tools of a connected service needs no question', async () => {
  const { config, work } = setUp();
  const may = permission(config, { id: 'job', folder: work }, new Trust(), new Set(['mcp__notion__open_tools']));
  const decision = async (tool_name) => (await may({ tool_name, tool_use_id: 'x', cwd: work })).hookSpecificOutput?.permissionDecision;
  assert.equal(await decision('mcp__notion__open_tools'), 'allow');
  assert.equal(await decision('mcp__other__open_tools'), undefined);
});
