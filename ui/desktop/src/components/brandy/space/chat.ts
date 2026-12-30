import { useCallback, useRef, useState } from 'react';
import { ensureModel } from '../models/ensureModel';
import { AppEvents } from '../../../constants/events';
import { formatAcpError } from '../../../acp/errors';
import { giveRole } from '../../../acp/notes';
import { createSession, nameChatAfterMessage } from '../../../sessions';
import { toastError } from '../../../toasts';
import type { ExtensionConfig } from '../../../types/extensions';
import type { UserInput } from '../../../types/message';
import type { FixedExtensionEntry } from '../../ConfigContext';
import { agentRecipe, type MarketingAgent } from '../agents';
import { leadExtensions, leadRole } from '../threads/role';
import { noteThread, readAgentModels, setMainChat } from '../workflows/store';
import { prepareSpare, takeSpare, type MakeSession } from './spare';

export const threadPath = (id: string) => `/pair?resumeSessionId=${encodeURIComponent(id)}`;

const announce = (event: string, detail?: object) =>
  window.dispatchEvent(new CustomEvent(event, { detail }));

/** Mounts a chat, so that it works on whether it is on screen or not. */
export function keepOpen(sessionId: string, initialMessage?: UserInput): void {
  announce(AppEvents.SESSION_CREATED);
  announce(AppEvents.ADD_ACTIVE_SESSION, { sessionId, initialMessage });
}

/** The chat that leads the work of a brand. It has the few tools it needs to hand work on. */
export async function createMainChat({
  brand,
  project,
  workingDir,
  agents,
  message,
  onMade,
}: {
  brand: string;
  project?: string;
  workingDir: string;
  agents: MarketingAgent[];
  message?: UserInput;
  /** Before the chat is on screen. */
  onMade?: (id: string) => void;
}): Promise<string> {
  await ensureModel();
  const session = await createSession(workingDir, { gooseExtensions: await leadExtensions() });
  await giveRole(session.id, leadRole(agents, project));
  if (message) await nameChatAfterMessage(session, message.msg);
  onMade?.(session.id);
  await setMainChat(brand, session.id);
  keepOpen(session.id, message);
  return session.id;
}

interface ThreadTools {
  extensions: FixedExtensionEntry[];
  /** The tools the user picked for this thread, in place of all that are on. */
  onlyTools?: ExtensionConfig[];
}

const wishFor = (workingDir: string, { extensions, onlyTools }: ThreadTools) => [
  workingDir,
  onlyTools ?? extensions,
];

const maker =
  (workingDir: string, { extensions, onlyTools }: ThreadTools): MakeSession =>
  (hidden) =>
    createSession(workingDir, { allExtensions: extensions, extensionConfigs: onlyTools, hidden });

/** Gets a thread without an agent ready while the user still writes its first message. */
export async function prepareThread(workingDir: string, tools: ThreadTools): Promise<void> {
  await ensureModel();
  await prepareSpare(wishFor(workingDir, tools), maker(workingDir, tools));
}

export async function createThread({
  brand,
  workingDir,
  agent,
  extensions,
  onlyTools,
  message,
  onMade,
}: ThreadTools & {
  brand: string;
  workingDir: string;
  agent: MarketingAgent | null;
  message?: UserInput;
  onMade?: (id: string) => void;
}): Promise<string> {
  const model = agent ? (await readAgentModels())[agent.name] : undefined;
  if (!model) await ensureModel();
  const tools = { extensions, onlyTools };
  const session = agent
    ? await createSession(workingDir, {
        allExtensions: extensions,
        extensionConfigs: onlyTools,
        agentRecipe: agentRecipe(agent, message?.msg ?? '', model),
      })
    : await takeSpare(wishFor(workingDir, tools), maker(workingDir, tools));
  if (message && !agent) await nameChatAfterMessage(session, message.msg);
  await noteThread(session.id, {
    brand,
    agent: agent?.name,
    createdAt: new Date().toISOString(),
  });
  onMade?.(session.id);
  keepOpen(session.id, message);
  return session.id;
}

/** Runs one start at a time and says so when it did not work. */
export function useStart() {
  const [starting, setStarting] = useState(false);
  const busy = useRef(false);

  const start = useCallback(async (create: () => Promise<string>): Promise<string | null> => {
    if (busy.current) return null;
    busy.current = true;
    setStarting(true);
    try {
      return await create();
    } catch (error) {
      console.error('Could not start a chat:', error);
      toastError({ title: 'It did not start', msg: formatAcpError(error) });
      return null;
    } finally {
      busy.current = false;
      setStarting(false);
    }
  }, []);

  return { starting, start };
}
