import { acpReadThinkingEffort, acpSaveThinkingEffort } from '../../../acp/providers';
import { deleteAgent, saveAgent, type MarketingAgent } from '../agents';
import type { AgentDraft } from '../AgentEditor';
import { refreshForAgent } from '../workflows/automations';
import { giveAgentModel, readAgentModels } from '../workflows/store';
import type { Pick } from './modelList';

/** New threads and scheduled tasks of this agent start with it. Null means the model Brandy has. */
export async function setAgentModel(agent: string, pick: Pick | null): Promise<void> {
  // Without a saved level the engine starts new chats with thinking off.
  if (pick?.reasoning && !(await acpReadThinkingEffort().catch(() => null))) {
    await acpSaveThinkingEffort('medium');
  }
  await giveAgentModel(agent, pick && { provider: pick.provider, model: pick.model });
  await refreshForAgent(agent);
}

/** Saves an agent. Its model goes along with a new name. */
export async function keepAgent(draft: AgentDraft, before?: MarketingAgent): Promise<void> {
  await saveAgent(draft, before?.path);
  const model = before && (await readAgentModels())[before.name];
  if (model && before.name !== draft.name) {
    await giveAgentModel(before.name, null);
    await giveAgentModel(draft.name, model);
  }
  await refreshForAgent(draft.name);
}

export async function removeAgent({ name, path }: MarketingAgent): Promise<void> {
  await deleteAgent(path);
  await giveAgentModel(name, null);
}
