import { useEffect } from 'react';
import { acpReadThinkingEffort, acpSaveThinkingEffort } from '../../../acp/providers';
import { setThinking, useThinking, type Thinking } from '../../../acp/thinking';
import { toastError } from '../../../toasts';
import type { ThinkingEffort } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { useKept } from '../kept';

const NAMES: Record<string, string> = {
  off: 'Off',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra',
  max: 'Max',
};
/** What the engine can keep for new chats. */
export const KEPT: ThinkingEffort[] = ['off', 'low', 'medium', 'high', 'max'];
const isKept = (level: string): level is ThinkingEffort => (KEPT as string[]).includes(level);

export const levelName = ({ levels, level }: Thinking): string =>
  NAMES[level] ?? levels.find(({ id }) => id === level)?.name ?? level;

/**
 * How hard the model of a chat thinks. Before a chat exists, this is what new ones start with.
 * Null for a model that has no such choice.
 */
export function useThinkingLevel(sessionId: string | null, canThink: boolean, alsoNew: boolean) {
  const own = useThinking(sessionId);
  const [forNew, setForNew] = useKept<ThinkingEffort | null>('thinking', null);

  useEffect(() => {
    if (sessionId || !canThink) return;
    acpReadThinkingEffort().then(
      (level) => setForNew(level ?? 'medium'),
      () => setForNew('medium')
    );
  }, [canThink, sessionId, setForNew]);

  const thinking: Thinking | null = sessionId
    ? own
    : canThink && forNew
      ? { levels: KEPT.map((id) => ({ id, name: NAMES[id] })), level: forNew }
      : null;

  const set = async (level: string) => {
    try {
      if (sessionId) await setThinking(sessionId, level);
      if ((!sessionId || alsoNew) && isKept(level)) {
        await acpSaveThinkingEffort(level);
        setForNew(level);
      }
    } catch (error) {
      toastError({ title: 'That was not changed', msg: errorMessage(error, 'Try again.') });
    }
  };

  return { thinking: thinking && thinking.levels.length > 1 ? thinking : null, set };
}
