import { useCallback } from 'react';
import {
  acpReadThinkingEffort,
  acpSaveDefaults,
  acpSaveThinkingEffort,
} from '../../../acp/providers';
import { addToRecentModels } from '../../../utils/recentModels';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { labelOf } from './labels';
import type { Pick } from './modelList';

export interface Chosen {
  model: string;
  provider: string;
}

/**
 * Switches one chat, or without a chat the model that new ones start with. The main chat does
 * both, because the threads that it starts should answer the same way.
 */
export function useChangeModel(sessionId: string | null, alsoNew = false) {
  const { changeModel, refreshCurrentModelAndProvider } = useModelAndProvider();
  return useCallback(
    async (pick: Pick, serviceName: string, before: Chosen | null): Promise<boolean> => {
      const saved = pick.reasoning ? await acpReadThinkingEffort().catch(() => null) : null;
      const effort = saved ?? 'medium';
      // Without a saved level the engine starts new chats with thinking off.
      if ((!sessionId || alsoNew) && pick.reasoning && !saved) await acpSaveThinkingEffort(effort);
      const changed = await changeModel(sessionId, {
        name: pick.model,
        provider: pick.provider,
        alias: pick.label === pick.model ? labelOf(pick.provider, pick.model) : pick.label,
        subtext: serviceName,
        ...(pick.reasoning && { request_params: { thinking_effort: effort } }),
      });
      if (changed && sessionId && alsoNew) {
        await acpSaveDefaults(pick.provider, pick.model);
        await refreshCurrentModelAndProvider();
      }
      if (changed && before) {
        const recent = (await window.electron.getSetting('recentModels')) ?? [];
        await window.electron.setSetting(
          'recentModels',
          addToRecentModels(recent, before.provider, before.model)
        );
      }
      return changed;
    },
    [alsoNew, changeModel, refreshCurrentModelAndProvider, sessionId]
  );
}
