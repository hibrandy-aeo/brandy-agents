// Tells Claude once what a chat is for. The app says it whenever it opens a chat, and Claude keeps
// every message, so a chat that is opened often would fill up with the same text.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROLE = '# Your role in this chat\n\n';
const KEPT_MS = 90 * 24 * 60 * 60 * 1000;

export class Role {
  constructor(configDir) {
    this.dir = path.join(configDir, 'brandy', 'claude-roles');
  }

  file(session) {
    return path.join(this.dir, `${createHash('sha256').update(String(session)).digest('hex').slice(0, 32)}.md`);
  }

  of(session) {
    try {
      return readFileSync(this.file(session), 'utf8');
    } catch {
      return '';
    }
  }

  isKnown(session, text) {
    if (!text.startsWith(ROLE)) return false;
    if (this.of(session) === text) return true;
    mkdirSync(this.dir, { recursive: true });
    for (const file of readdirSync(this.dir).map((name) => path.join(this.dir, name))) {
      if (Date.now() - statSync(file).mtimeMs > KEPT_MS) rmSync(file, { force: true });
    }
    writeFileSync(this.file(session), text);
    return false;
  }

  /** A summary keeps what was done, and not who Claude is in this chat. */
  sayAfterSummary = async ({ session_id }) => {
    const additionalContext = this.of(session_id);
    return additionalContext ? { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } } : {};
  };
}
