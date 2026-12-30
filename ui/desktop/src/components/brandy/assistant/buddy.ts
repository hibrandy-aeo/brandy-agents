import type { GooseExtension } from '@aaif/goose-acp-client';
import { acpChatSessionController } from '../../../acp/chatSessionController';
import { acpChatSessionStore } from '../../../acp/chatSessionStore';
import { getConfiguredGooseExtensions, gooseExtensionName } from '../../../acp/extensions';
import { giveRole } from '../../../acp/notes';
import { acpRenameSession } from '../../../acp/sessions';
import { AppEvents } from '../../../constants/events';
import { createSession } from '../../../sessions';
import { getInitialWorkingDir } from '../../../utils/workingDir';
import { chatTitle, modelSettings } from '../agents';
import { textOf } from '../job/documents';
import { isOnThisComputer } from '../modelNames';
import { loadSessions } from '../threads/sessions';
import type { Chosen } from '../models/useChangeModel';
import { ensureModel } from '../models/ensureModel';
import {
  brandsReady,
  changeAssistant,
  newId,
  noteThread,
  readAgentModels,
  readAssistant,
  readProjects,
} from '../workflows/store';
import { BUDDY, BUDDY_RECIPE, buddyRole } from './role';

export const BUDDY_PATH = '/assistant';
const MOST_NOTES = 40;

async function ownTools(): Promise<GooseExtension> {
  const marketing = (await getConfiguredGooseExtensions()).find(
    ({ extension }) => gooseExtensionName(extension) === 'marketing'
  )?.extension;
  if (marketing?.type !== 'mcp' || !('command' in marketing.server)) {
    throw new Error('The tools of the app are missing. Restart the app and try again.');
  }
  return {
    ...marketing,
    description: 'Notes, the work in the app, and the way to Brandy',
    available_tools: [],
    server: { ...marketing.server, name: 'buddy', args: ['buddy'] },
  };
}

/** Tells the chat what Buddy knows. The engine remembers it until the app closes. */
export async function tellBuddy(chat: string): Promise<void> {
  const [{ notes }, { brands }, projects] = await Promise.all([
    readAssistant(),
    brandsReady(),
    readProjects(),
  ]);
  await giveRole(chat, buddyRole(notes, [...brands, ...projects]));
}

let starting: Promise<string> | null = null;

async function openChat(): Promise<string> {
  const { chat } = await readAssistant();
  if (chat) return chat;
  const model = (await readAgentModels())[BUDDY];
  if (!model) await ensureModel();
  const session = await createSession(getInitialWorkingDir(), {
    gooseExtensions: [await ownTools()],
    agentRecipe: { ...BUDDY_RECIPE, ...modelSettings(model) },
  });
  await acpRenameSession(session.id, BUDDY);
  await noteThread(session.id, { assistant: true, title: BUDDY, agent: BUDDY });
  await changeAssistant((all) => ({ ...all, chat: session.id }));
  await tellBuddy(session.id);
  return session.id;
}

/** The conversation with Buddy. Makes one when there is none. */
export const startBuddy = (): Promise<string> =>
  (starting ??= openChat().finally(() => (starting = null)));

/** The old conversation stays, as a thread among the others. */
export async function startOver(): Promise<void> {
  const { chat } = await readAssistant();
  if (!chat) return;
  acpChatSessionController.stop(chat);
  const asked = acpChatSessionStore
    .getSnapshot(chat)
    ?.messages.find(({ role, metadata }) => role === 'user' && metadata.userVisible);
  const title = `${BUDDY}: ${chatTitle(asked ? textOf(asked) : '') || 'a conversation'}`;
  await acpRenameSession(chat, title);
  await noteThread(chat, { assistant: false, resolved: true, unread: false, title });
  await changeAssistant((all) => ({ ...all, chat: '' }));
  window.dispatchEvent(new CustomEvent(AppEvents.SESSION_RENAMED, { detail: { sessionId: chat } }));
}

/** Whether the open conversation runs on this model. What is not known counts as no. */
async function runsOn(chat: string, { provider, model }: Chosen): Promise<boolean> {
  const open = acpChatSessionStore.getSnapshot(chat)?.session;
  if (open?.provider_name) {
    return open.provider_name === provider && open.model_config?.model_name === model;
  }
  const kept = (await loadSessions()).find(({ id }) => id === chat);
  return kept?.providerId === provider && kept.modelId === model;
}

/**
 * The user chose where Buddy runs. A conversation that ran elsewhere is put away, so that it
 * neither goes on online unnoticed nor takes along what was said on this computer.
 */
export async function turnOn(model: Chosen): Promise<void> {
  const { chat } = await readAssistant();
  if (chat && !(await runsOn(chat, model))) await startOver();
  await changeAssistant((all) => ({ ...all, on: true }));
}

export async function turnOff(): Promise<void> {
  const { chat } = await readAssistant();
  if (chat) acpChatSessionController.stop(chat);
  await changeAssistant((all) => ({ ...all, on: false }));
}

export const sameNote = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

export const keepNote = (text: string) =>
  changeAssistant((all) =>
    all.notes.some((note) => sameNote(note.text, text))
      ? all
      : {
          ...all,
          notes: [...all.notes, { id: newId('note'), text: text.trim() }].slice(-MOST_NOTES),
        }
  );

export const dropNote = (id: string) =>
  changeAssistant((all) => ({ ...all, notes: all.notes.filter((note) => note.id !== id) }));

/** Where the chat really runs, which the choice for new ones doesn't say. */
export const providerOf = (chat: string): string | undefined =>
  acpChatSessionStore.getSnapshot(chat)?.session?.provider_name ?? undefined;

/** An unknown service counts as online, so that nothing leaves the computer unnoticed. */
export const staysHere = (provider: string | null | undefined): boolean =>
  !!provider && isOnThisComputer(provider);
