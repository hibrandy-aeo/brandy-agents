import type { ScheduledJobDto, SessionInfo } from '@aaif/goose-acp-client';
import { acpExportSession, acpRenameSession } from '../../../acp/sessions';
import { AppEvents } from '../../../constants/events';
import type { Message } from '../../../types/message';
import { finalDocument, resultFolder } from '../job/documents';
import { troubleOf, WHAT_WENT_WRONG, type Trouble } from '../job/trouble';
import { threadPath } from '../space/chat';
import { noteAutomation } from './store';
import type { Automation } from './types';

/** What the engine calls every run of a schedule. We give a run its real name once it is dealt with. */
const ENGINE_NAME = /^Scheduled job: /;

export const isNewRun = ({ title }: Pick<SessionInfo, 'title'>) => ENGINE_NAME.test(title ?? '');

/** The engine keeps its own troubles as a kind of their own, which a chat shows as plain text. */
type KeptMessage = Omit<Message, 'content'> & {
  content: (Message['content'][number] | { type: 'error'; message: string })[];
};

const asInChat = (message: KeptMessage): Message => ({
  ...message,
  content: message.content.map((part) =>
    part.type === 'error' ? { type: 'text', text: part.message } : part
  ),
});

/** What a run stopped at. Trouble that the engine got over by itself doesn't count. */
function troubleAtTheEnd(messages: Message[]): Trouble | null {
  const last = messages.findLast(({ role }) => role === 'assistant');
  return last ? troubleOf(last) : null;
}

const RECENT_MS = 10 * 60_000;
/** The last run of each schedule that had a chat, which the user may delete at any time. */
const hadChat = new Map<string, string>();

/** The engine keeps it to itself when the model of a run doesn't start, and makes no chat for it. */
export async function settleLostRun(
  { id, name, neverStarted }: Automation,
  { lastRun, currentlyRunning }: ScheduledJobDto,
  runs: SessionInfo[]
): Promise<void> {
  if (!lastRun || currentlyRunning || neverStarted === lastRun) return;
  // Chats carry whole seconds.
  const began = Math.floor(Date.parse(lastRun) / 1000) * 1000;
  if (runs.some(({ updatedAt }) => Date.parse(updatedAt ?? '') >= began)) hadChat.set(id, lastRun);
  if (hadChat.get(id) === lastRun || Date.now() - began > RECENT_MS) return;
  await noteAutomation(id, { stopped: { kind: 'noStart' }, neverStarted: lastRun });
  await window.electron.brandy.notify({
    kind: 'schedules',
    title: `${name} did not start`,
    body: WHAT_WENT_WRONG.noStart,
    route: '/settings?section=models',
  });
}

/** A run that just finished leaves its result in the brand's folder and gets a name people know. */
export async function settleRun(
  { id, name, brandId }: Automation,
  { sessionId, updatedAt }: SessionInfo
): Promise<void> {
  try {
    const session = JSON.parse(await acpExportSession(sessionId, 'json')) as {
      name: string;
      conversation?: KeptMessage[];
    };
    // Another window of the app can have dealt with it since the list was made.
    if (!isNewRun({ title: session.name })) return;
    const messages = (session.conversation ?? []).map(asInChat);
    const trouble = troubleAtTheEnd(messages);
    await noteAutomation(id, { stopped: trouble ? { sessionId, kind: trouble.kind } : undefined });
    const document = !trouble && finalDocument(messages, name);
    if (trouble) {
      await window.electron.brandy.notify({
        kind: 'schedules',
        title: `${name} stopped`,
        body: WHAT_WENT_WRONG[trouble.kind],
        route: threadPath(sessionId),
      });
    } else if (document) {
      await window.electron.brandy.files.saveResults(
        resultFolder(updatedAt ?? undefined, name),
        [{ title: name, text: document.text }],
        brandId
      );
    }
  } catch (error) {
    console.error(`[Brandy] The result of ${name} was not saved as a file:`, error);
  }
  await acpRenameSession(sessionId, name);
  window.dispatchEvent(
    new CustomEvent(AppEvents.SESSION_RENAMED, {
      detail: { sessionId, newName: name, userInitiated: false },
    })
  );
}
