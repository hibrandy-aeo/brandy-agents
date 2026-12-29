import { acpChatSessionController } from '../../acp/chatSessionController';
import { acpChatSessionActions, acpChatSessionStore } from '../../acp/chatSessionStore';
import { encodeRecipe } from '../../acp/recipe';
import { acpDeleteSession, hiddenSessions } from '../../acp/sessions';
import { createUserMessage, getTextAndImageContent } from '../../types/message';
import { getEffectiveWorkingDir } from '../../utils/workingDir';

const TIMEOUT_MS = 240000;

/** One question to the user's model in a chat that is deleted straight after. */
export async function askForText(role: string, prompt: string): Promise<string> {
  const recipeDeeplink = await encodeRecipe({
    version: '1.0.0',
    title: 'Quick question',
    description: 'One question to the model',
    instructions: `${role} No tools, no explanation.`,
  });
  const session = await acpChatSessionController.createSession(await getEffectiveWorkingDir(), [], {
    recipeDeeplink,
  });
  hiddenSessions.add(session.id);
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        acpChatSessionController.stop(session.id);
        reject(new Error('The model took too long.'));
      }, TIMEOUT_MS);
      acpChatSessionController
        .submitMessage(session.id, createUserMessage(prompt), {
          getCurrentSnapshot: () => acpChatSessionStore.getSnapshot(session.id),
          onFinish: (outcome) => {
            clearTimeout(timer);
            if (outcome.status === 'failed') {
              reject(new Error(outcome.message || 'The model gave no answer.'));
            } else {
              resolve();
            }
          },
        })
        .catch((error) => {
          clearTimeout(timer);
          reject(error);
        });
    });
    const messages = acpChatSessionStore.getSnapshot(session.id)?.messages ?? [];
    const answer = [...messages].reverse().find((message) => message.role === 'assistant');
    return answer ? getTextAndImageContent(answer).textContent : '';
  } finally {
    // The engine gives a deleted chat's id to the next new chat, so nothing of this one may stay.
    void acpDeleteSession(session.id)
      .then(() => acpChatSessionActions.deleteSnapshot(session.id))
      .catch((error) => console.warn('[Brandy] Could not remove the throwaway chat:', error));
  }
}

export async function askForJson(role: string, prompt: string): Promise<unknown> {
  const text = await askForText(`${role} Reply with JSON only.`, prompt);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('The model did not answer as asked.');
  return JSON.parse(text.slice(start, end + 1));
}
