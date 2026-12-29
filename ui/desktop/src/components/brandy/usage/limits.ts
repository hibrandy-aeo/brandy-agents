import type { ChatGptUseState, ClaudeGauge, PlanLimit } from '../../../brandy/api';
import { LOCAL_PROVIDER } from '../modelNames';
import { CHATGPT, isHungry, manageUsage } from '../models/chatgpt';
import { CLAUDE_CODE, claudePlan, manageClaudeUsage, useClaude } from '../models/claude';
import { PLAN_PROGRAMS } from '../models/plans';

const DAY = 24 * 60 * 60_000;

export function resets(at: string): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (date.getTime() - Date.now() < DAY) return `resets at ${time}`;
  return `resets ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

export interface PlanUse {
  name: string;
  limits: PlanLimit[];
  /** Why there is nothing to see, or how to make the plan last. */
  note?: string;
  onManage?: () => void;
}

/** What the service of a chat says about its plan. Nothing here is ever guessed. */
export function usePlanUse(
  provider: string | null,
  model: string | null,
  gauge: ClaudeGauge | null,
  use: ChatGptUseState | null
): PlanUse | null {
  const claude = useClaude();
  if (provider === LOCAL_PROVIDER)
    return {
      name: 'this computer',
      limits: [],
      note: 'Free, with no limit on how much you use it.',
    };
  if (provider === CLAUDE_CODE)
    return {
      name: claude ? claudePlan(claude) : 'Claude',
      limits: gauge?.limits ?? [],
      note: gauge?.limits.length
        ? undefined
        : 'Claude tells how much is used with its next answer.',
      onManage: manageClaudeUsage,
    };
  if (provider === CHATGPT)
    return {
      name: 'ChatGPT',
      limits: use?.limits ?? [],
      note: !use?.limits.length
        ? 'ChatGPT shows on its own page how much of your limit is left.'
        : model && isHungry(model)
          ? 'With a lighter model, your limit lasts longer.'
          : undefined,
      onManage: manageUsage,
    };
  const plan = PLAN_PROGRAMS[provider ?? ''];
  if (!plan) return null;
  return {
    name: plan.name,
    limits: gauge?.limits ?? [],
    note: gauge?.limits.length ? undefined : `${plan.name} shows on its own page how much is used.`,
    onManage: () => void window.electron.openExternal(plan.usage),
  };
}
