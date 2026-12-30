import type { Session } from '../types/session';
import type { TextContent } from '../types/message';
import { getAcpClient } from './acpConnection';

export const CLAUDE_CODE = 'claude-acp';

/** Programs that run their own tools: Claude Code, and those of a Gemini and a Grok plan. */
const WORK_BY_THEMSELVES = new Set([CLAUDE_CODE, 'pi-acp', 'codex-acp']);
export const worksByItself = (provider: string | null | undefined) =>
  WORK_BY_THEMSELVES.has(provider ?? '');

type Note = TextContent & { type: 'text' };

/** Read by the agent alone: the engine passes it on and keeps it, the chat leaves it out. */
export const noteForAgent = (text: string): Note => ({
  type: 'text',
  text,
  annotations: { audience: ['assistant'] },
});

export const isNoteForAgent = (content: { annotations?: { audience?: unknown } | null }) => {
  const audience = content.annotations?.audience;
  return Array.isArray(audience) && audience.length > 0 && !audience.includes('user');
};

const roles = new Map<string, string>();
const told = new Map<string, string>();

/** What this chat is for. Said again whenever the app starts, so that it can change with it. */
export async function giveRole(sessionId: string, text: string): Promise<void> {
  if (roles.get(sessionId) === text) return;
  const client = await getAcpClient();
  await client.goose.sessionSystemPromptSet_unstable({
    sessionId,
    mode: 'append',
    key: 'brandy-role',
    text,
  });
  roles.set(sessionId, text);
}

/** The engine gives the id of a deleted chat to the next new one, which has to hear its own role. */
export function forgetRole(sessionId: string): void {
  roles.delete(sessionId);
  told.delete(sessionId);
}

/**
 * Such a program gets no instructions from the engine, and its tools don't say which job they work
 * for. So each message brings the name of the job, and the first one what the agent has to know.
 */
export function notesForClaude(sessionId: string, session: Session | undefined): Note[] {
  if (!session || !worksByItself(session.provider_name)) {
    told.delete(sessionId);
    return [];
  }
  const instructions = [session.recipe?.instructions, roles.get(sessionId)]
    .filter(Boolean)
    .join('\n\n');
  const news = !!instructions && told.get(sessionId) !== instructions;
  told.set(sessionId, instructions);
  return [
    noteForAgent(`<brandy-job id="${sessionId}"/>`),
    ...(news ? [noteForAgent(`# Your role in this chat\n\n${instructions}`)] : []),
  ];
}
