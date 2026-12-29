// Claude Code sends its tools with every request, and some of them explain themselves for pages. This
// small plugin says in short what the longest do, keeps the rare ones back until Claude looks for
// them by name, and brings in web search at once, because looking for it costs a whole extra round.
// Claude Code before 2.1.293 leaves such a plugin out, and then everything is as it was.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LATER = ['Bash', 'PowerShell', 'Grep'];
const NOW = ['WebSearch'];
const SHORT = {
  Agent: `Hands a separate part of a job to an agent of the team, which works on its own and reports back to you.

- subagent_type: a name from the list of agents.
- The agent knows nothing of this chat. Give it the goal, what you know already, addresses and file names, and how long its answer may be.
- The user does not see its report, so tell them what matters. Never guess what it will say.
- Do small jobs yourself, and do not repeat the work you handed over.`,
  Read: `Reads a file on this computer.

- file_path: the whole path, not a relative one.
- A call returns up to 25,000 tokens. A longer file comes as its first page, or as an error that says how to read it. When you know which part you need, read only that part.
- Lines come with their numbers. Pictures are shown to you. PDFs over 10 pages need pages, at most 20 in one call. Jupyter notebooks work too.
- A folder, a missing file or an empty file gives an error. Don't read a file again that you just changed: a change that failed says so.`,
  Skill: `Opens a skill: a guide for one kind of task, with the steps to follow. The skills are listed with one line each. When one fits the task, open it first and work by it instead of your usual way.

- skill: the exact name from the list, without a slash. Never guess a name.
- args: what the user gave with it, if anything.

The user can also ask for one as /name. When a <command-name> block is already in this turn, the skill is open: follow it.`,
};

const REGISTER = `const deferred = (tools, isDeferred) => tools.map((tool) => [tool, { isDeferred }]);
const CHANGES = [
  ...deferred(${JSON.stringify(LATER)}, true),
  ...deferred(${JSON.stringify(NOW)}, false),
  ...Object.entries(${JSON.stringify(SHORT)}).map(([tool, description]) => [tool, { description }]),
];
export function register(on) {
  for (const [tool, change] of CHANGES) {
    on('tool.describe', { tool }, async ($, event, next) => ({ ...(await next(event)), ...change }));
  }
}
`;

const FILES = {
  '.claude-plugin/plugin.json': JSON.stringify({
    name: 'brandy-slim',
    version: '1.0.0',
    description: 'Shows Claude the tools that a job needs, and the rest when it looks for them',
  }),
  'hooks/hooks.json': JSON.stringify({ modules: ['./register.js'] }),
  'hooks/register.js': REGISTER,
};

export function slimPlugin(dir) {
  const folder = path.join(dir, 'slim');
  for (const [name, text] of Object.entries(FILES)) {
    const file = path.join(folder, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return { type: 'local', path: folder };
}
