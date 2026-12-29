import { plain } from '../../brandy/brandText';
import type { Recipe } from '../../recipe';
import { agentLook, type MarketingAgent } from './agents';
import { SAFE_EXTENSIONS } from './safeTools';

export function scheduledTaskRecipe(
  agent: MarketingAgent | null,
  task: string,
  readOnly: boolean,
  brand?: string
): Recipe {
  const unattended =
    'This task runs on a schedule and nobody is watching. Finish it without asking questions. Put the full result in your last message. Never send, publish, buy or delete anything.';
  return {
    version: '1.0.0',
    title: `${agentLook(agent).short}: ${task.trim().replace(/\s+/g, ' ').slice(0, 48)}`,
    description: agent?.description ?? 'A scheduled marketing task',
    instructions: plain([agent?.instructions, unattended, brand].filter(Boolean).join('\n\n')),
    prompt: plain(task.trim()),
    ...(readOnly && { extensions: SAFE_EXTENSIONS }),
  } as Recipe;
}
