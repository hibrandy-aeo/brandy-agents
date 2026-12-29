import { useCallback, useState } from 'react';
import { AppEvents } from '../../../constants/events';
import { formatAcpError } from '../../../acp/errors';
import { useNavigation } from '../../../hooks/useNavigation';
import { createSession } from '../../../sessions';
import { toastError } from '../../../toasts';
import { getEffectiveWorkingDir } from '../../../utils/workingDir';
import { useConfig } from '../../ConfigContext';
import { ensureModel } from '../models/ensureModel';
import { useAgents } from '../useAgents';
import { buildStepMessages, newRun, runRecipe } from './compile';
import { putRun, rememberAnswers } from './store';
import type { Workflow } from './types';

/** Opens a chat for the workflow and sends its first step. The chat runs the rest. */
export function useStartWorkflow() {
  const setView = useNavigation();
  const { extensionsList } = useConfig();
  const { agents } = useAgents();
  const [starting, setStarting] = useState(false);

  const start = useCallback(
    async (workflow: Workflow, values: Record<string, string>) => {
      if (starting) return false;
      setStarting(true);
      try {
        await ensureModel();
        const messages = buildStepMessages(workflow, values, agents);
        const session = await createSession(await getEffectiveWorkingDir(), {
          allExtensions: extensionsList,
          agentRecipe: runRecipe(workflow),
        });
        await putRun(newRun(session.id, workflow, messages, values));
        void rememberAnswers(values);
        const initialMessage = { msg: messages[0], images: [] };
        window.dispatchEvent(new CustomEvent(AppEvents.SESSION_CREATED));
        window.dispatchEvent(
          new CustomEvent(AppEvents.ADD_ACTIVE_SESSION, {
            detail: { sessionId: session.id, initialMessage },
          })
        );
        setView('pair', { disableAnimation: true, resumeSessionId: session.id, initialMessage });
        return true;
      } catch (error) {
        console.error('Failed to start workflow:', error);
        toastError({ title: 'The workflow did not start', msg: formatAcpError(error) });
        return false;
      } finally {
        setStarting(false);
      }
    },
    [agents, extensionsList, setView, starting]
  );

  return { start, starting };
}
