// What every program that does the engine's work has to be told about a chat of this app: which chat
// it is, where our own tools are, and what the agent is there for.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Role } from './role.js';

const MARK = /<brandy-job id="([\w-]+)"\s*\/>\s*/;

/** The engine's own short name of a tool server. Permissions and guardrails know its tools by it. */
export const serverKey = (name) => String(name).replace(/\s/g, '').replace(/[^\w-]/gu, '_').toLowerCase();

/** The plugins that the user added in the app, as far as they bring skills. */
export function addedPlugins(configDir) {
  const home = path.join(configDir, '..', '.agents', 'plugins');
  if (!existsSync(home)) return [];
  return readdirSync(home)
    .map((name) => path.join(home, name))
    .filter((folder) => existsSync(path.join(folder, 'skills')))
    .map((folder) => {
      const { name, description } = JSON.parse(readFileSync(path.join(folder, 'plugin.json'), 'utf8'));
      return { folder, about: { name, description } };
    });
}

/** Our tools that one program answers for all chats. See `shared.js` of the marketing tools. */
const SHARED = new Set(['marketing', 'lead', 'threads', 'chrome', 'memory']);
/** The engine leaves this in an address when it couldn't fill it in. */
const PLACE = '${BRANDY_TOOLS_URL}/';
const isOurs = (command) => /^brandy-tools(\.exe)?$/i.test(path.basename(String(command ?? '')));

export class Chats {
  /** `shared` is where our own tools answer that run once for all chats, and the key to them. */
  constructor(configDir, shared) {
    this.configDir = configDir;
    this.shared = shared;
    this.job = { id: '', folder: '' };
    this.role = new Role(configDir);
    this.dir = mkdtempSync(path.join(os.tmpdir(), 'brandy-claude-'));
    this.jobFile = path.join(this.dir, 'job');
    writeFileSync(this.jobFile, '');
  }

  close() {
    rmSync(this.dir, { recursive: true, force: true });
  }

  /** Which of our own tools a server brings, such as "search". Empty for all others. */
  jobOf({ command, args, url }) {
    if (isOurs(command)) return args?.[0] ?? 'marketing';
    const place = [PLACE, `${this.shared?.url}/`].find((start) => String(url ?? '').startsWith(start));
    return place ? new URL(url.slice(place.length), 'http://here').pathname.slice(1) : '';
  }

  /** Claude Code doesn't tell a tool which chat and folder it works for. */
  placed(server, folder) {
    const job = this.jobOf(server);
    if (!job) return server;
    if (this.shared && SHARED.has(job)) {
      const { url, key } = this.shared;
      return {
        type: 'http',
        name: server.name,
        url: `${url}/${job}?${new URLSearchParams({ folder, job_file: this.jobFile })}`,
        headers: [{ name: 'Authorization', value: `Bearer ${key}` }],
      };
    }
    const own = [
      { name: 'BRANDY_JOB_FILE', value: this.jobFile },
      { name: 'BRANDY_CONFIG_DIR', value: this.configDir },
    ];
    return { ...server, env: [...(server.env ?? []), ...own] };
  }

  /** The app marks each message with the job it belongs to. Claude never sees the mark. */
  asking(params) {
    return params.prompt.flatMap((block) => {
      if (block.type === 'text' && this.role.isKnown(params.sessionId, block.text)) return [];
      const mark = block.type === 'text' && MARK.exec(block.text);
      if (!mark) return [block];
      this.job.id = mark[1];
      writeFileSync(this.jobFile, mark[1]);
      const text = block.text.replace(MARK, '');
      return text.trim() ? [{ ...block, text }] : [];
    });
  }
}
