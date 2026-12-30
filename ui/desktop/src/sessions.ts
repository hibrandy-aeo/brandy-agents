import type { Session } from './types/session';
import type { ExtensionConfig } from './types/extensions';
import type { GooseExtension } from '@aaif/goose-acp-client';
import type { setViewType } from './hooks/useNavigation';
import type { FixedExtensionEntry } from './components/ConfigContext';
import { AppEvents } from './constants/events';
import { acpChatSessionActions, acpChatSessionStore } from './acp/chatSessionStore';
import { acpRenameSession } from './acp/sessions';
import { chatTitle } from './components/brandy/agents';
import { acpChatSessionController } from './acp/chatSessionController';
import { getConfiguredGooseExtensions, gooseExtensionName } from './acp/extensions';
import { encodeRecipe } from './acp/recipe';
import type { Recipe } from './recipe';

export function getSessionDisplayName(session: Session): string {
  if (session.user_set_name) {
    return session.name;
  }
  if (session.recipe?.title) {
    return session.recipe.title;
  }
  return session.name;
}

/** Our own checklist took the place of the engine's task list, which the user never sees. */
const REPLACED = new Set(['todo']);

interface CreateSessionOptions {
  /** The agent or workflow that leads. It only sets instructions, and the model of an agent. */
  agentRecipe?: Pick<Recipe, 'version' | 'title' | 'description' | 'instructions' | 'settings'>;
  extensionConfigs?: ExtensionConfig[];
  allExtensions?: FixedExtensionEntry[];
  /** Exactly these, for a chat that may not use everything that is turned on. */
  gooseExtensions?: GooseExtension[];
  /** Made ahead of time, before anyone asked for it. */
  hidden?: boolean;
}

/**
 * Three-valued on purpose. `undefined` means the caller is not naming a set and the
 * backend should use the configured one; `[]` means the user asked for a session with
 * no extensions at all. Collapsing the two is what made an all-off selection come back
 * with the default extensions.
 */
function selectedExtensionConfigs(options?: CreateSessionOptions): ExtensionConfig[] | undefined {
  if (options?.extensionConfigs) {
    return options.extensionConfigs;
  }
  if (options?.allExtensions) {
    const enabled = options.allExtensions
      .filter((extension) => extension.enabled && !REPLACED.has(extension.name))
      .map((extension) => {
        const { enabled: _enabled, ...config } = extension;
        return config as ExtensionConfig;
      });
    // An empty configured list is also what this looks like before the config
    // finishes loading, so it stays "not specified" rather than becoming an
    // explicit empty selection. Only `extensionConfigs` can express that.
    return enabled.length > 0 ? enabled : undefined;
  }
  return undefined;
}

async function resolveGooseExtensions(
  selected: ExtensionConfig[] | undefined
): Promise<GooseExtension[] | undefined> {
  if (selected === undefined) {
    return undefined;
  }
  if (selected.length === 0) {
    return [];
  }
  const selectedNames = new Set(selected.map((config) => config.name));
  return (await getConfiguredGooseExtensions())
    .filter((entry) => selectedNames.has(gooseExtensionName(entry.extension)))
    .map((entry) => entry.extension);
}

export async function createSession(
  workingDir: string,
  options?: CreateSessionOptions
): Promise<Session> {
  const gooseExtensions =
    options?.gooseExtensions ?? (await resolveGooseExtensions(selectedExtensionConfigs(options)));
  const recipeDeeplink = options?.agentRecipe && (await encodeRecipe(options.agentRecipe));
  return acpChatSessionController.createSession(workingDir, gooseExtensions, {
    recipeDeeplink,
    hidden: options?.hidden,
  });
}

/** Names a chat after its first message, which saves the extra AI call that would name it. */
export async function nameChatAfterMessage(session: Session, message?: string): Promise<void> {
  const name = chatTitle(message ?? '');
  if (!name) return;
  try {
    await acpRenameSession(session.id, name);
    const current = acpChatSessionStore.getSnapshot(session.id)?.session ?? session;
    acpChatSessionActions.setSessionMetadata(session.id, { ...current, name });
  } catch (error) {
    console.warn('Could not name the chat:', error);
  }
}

export async function startNewSession(
  initialText: string | undefined,
  setView: setViewType,
  workingDir: string,
  options?: { allExtensions?: FixedExtensionEntry[] }
): Promise<Session> {
  const session = await createSession(workingDir, options);
  await nameChatAfterMessage(session, initialText);
  window.dispatchEvent(new CustomEvent(AppEvents.SESSION_CREATED, { detail: { session } }));

  const initialMessage = initialText ? { msg: initialText, images: [] } : undefined;

  const eventDetail = {
    sessionId: session.id,
    initialMessage,
  };

  window.dispatchEvent(
    new CustomEvent(AppEvents.ADD_ACTIVE_SESSION, {
      detail: eventDetail,
    })
  );

  setView('pair', {
    disableAnimation: true,
    initialMessage,
    resumeSessionId: session.id,
  });
  return session;
}
