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
const SHARED = new Set(['marketing', 'lead', 'threads', 'buddy', 'chrome', 'memory']);
/** The engine leaves this in an address when it couldn't fill it in. */
const PLACE = '${BRANDY_TOOLS_URL}/';
const isOurs = (command) => /^brandy-tools(\.exe)?$/i.test(path.basename(String(command ?? '')));

/** Where the app says that both answer. */
export function placesFrom(env) {
  const { BRANDY_TOOLS_URL: url, BRANDY_TOOLS_KEY: key, BRANDY_TOOLS_SERVICES_URL: services } = env;
  return [url && { url, key }, services && { url: services, key: env.BRANDY_TOOLS_SERVICES_KEY }];
}

export class Chats {
  /** `shared` is where our own tools answer that run once for all chats, and the key to them. `services` is the way to the connected ones. */
  constructor(configDir, shared, services) {
    this.configDir = configDir;
    this.shared = shared;
    this.services = services;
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
    if (!job) return this.reached(server);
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

  /** The app signs in to a connected tool and keeps the key, so the way there leads through the app. */
  reached(server) {
    const headers = server.headers ?? [];
    if (!this.services || server.type !== 'http' || headers.some(({ name }) => /^authorization$/i.test(name))) return server;
    const { url, key } = this.services;
    return {
      ...server,
      url: `${url}${encodeURIComponent(server.name)}?${new URLSearchParams({ to: server.url })}`,
      headers: [...headers, { name: 'Authorization', value: `Bearer ${key}` }],
    };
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
