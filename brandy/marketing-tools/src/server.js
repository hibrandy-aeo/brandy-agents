// Minimal MCP server over stdio: newline-delimited JSON-RPC, no dependencies.
import { createInterface } from 'node:readline';
import { reminder } from './checklist.js';
import { jobOf } from './job.js';
import { forThisBrand } from './studio/tools.js';
import { remindersFor, WRITE_TO_THREAD } from './team.js';
import { TOOLS } from './tools.js';

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCTIONS =
  'Marketing tools that run on this computer: checks for websites, exported files and posts, and makers of documents, images and videos. When the user wants to be reminded of something, use marketing__set_reminder.';

export const MARKETING = { name: 'marketing', title: 'Marketing tools', version: '0.4.0', instructions: INSTRUCTIONS, tools: [...TOOLS, WRITE_TO_THREAD, ...remindersFor(process.env.BRANDY_CONFIG_DIR)] };

/** Claude Code reads a tool only when it looks for it, and each such look is a whole extra round. */
const IN_MOST_JOBS = new Set(['read_page', 'make_document', 'checklist', 'remember', 'start_thread', 'message_thread', 'make_design', 'make_post_images']);
const listed = ({ run: _run, ...tool }) => ({
  ...forThisBrand(tool),
  ...(IN_MOST_JOBS.has(tool.name) && { _meta: { 'anthropic/alwaysLoad': true } }),
});

const FOR_LEAD = ['read_page', 'check_post', 'offer_connection', 'save_skill'];
/** The main chat answers and hands work on. With every tool in reach it would do the work itself. */
export const LEAD = {
  ...MARKETING,
  instructions: 'Marketing tools that run on this computer.',
  tools: TOOLS.filter(({ name }) => FOR_LEAD.includes(name)),
};

export async function handle(msg, server = MARKETING) {
  const { id, method, params = {} } = msg;
  if (id === undefined || id === null) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return ok({
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[1],
        capabilities: { tools: {} },
        serverInfo: { name: server.name, title: server.title ?? server.name, version: server.version },
        instructions: server.instructions,
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: server.tools.map(listed) });
    case 'tools/call': {
      const t = server.tools.find((x) => x.name === params.name);
      if (!t) return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params.name}` } };
      try {
        const args = params.arguments || {};
        for (const k of t.inputSchema.required) if (args[k] === undefined || args[k] === '') throw new Error(`"${k}" is missing.`);
        const result = await t.run(args, params._meta);
        if (result.content) return ok(result);
        const { text, artifact, picture, show = artifact && { brandyArtifact: artifact } } = typeof result === 'string' ? { text: result } : result;
        const behind = t.name === 'checklist' ? '' : reminder(jobOf(params._meta));
        const content = [{ type: 'text', text: behind ? `${text}\n\n${behind}` : text }, ...(picture ? [{ type: 'image', data: picture, mimeType: 'image/jpeg' }] : [])];
        // The app draws its cards from this part. The engine keeps it out of what the model reads.
        // Claude Code would read that part instead of the text and drop it, so there it travels as marked text.
        if (show && params._meta?.['claudecode/toolUseId'])
          return ok({ content: [...content, { type: 'text', text: `<brandy-card>${JSON.stringify(show)}</brandy-card>` }] });
        return ok({ content, ...(show ? { structuredContent: show } : {}) });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: String(e?.message || e) }], isError: true });
      }
    }
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
}

export function serve(server) {
  const rl = createInterface({ input: process.stdin });
  let pending = 0;
  let closed = false;
  const done = () => closed && pending === 0 && process.exit(0);
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    pending++;
    const reply = await handle(msg, server).catch((e) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32603, message: String(e?.message || e) } }));
    if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
    pending--;
    done();
  });
  rl.on('close', () => {
    closed = true;
    done();
  });
}
