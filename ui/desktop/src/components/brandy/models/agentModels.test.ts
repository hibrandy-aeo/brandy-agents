import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentRecipe, type MarketingAgent } from '../agents';
import { scheduledTaskRecipe } from '../scheduledTask';
import type { Pick } from './modelList';

vi.mock('../agents', async (original) => ({
  ...(await original<object>()),
  saveAgent: vi.fn(),
  deleteAgent: vi.fn(),
}));
vi.mock('../workflows/automations', () => ({ refreshForAgent: vi.fn() }));
vi.mock('../../../acp/providers', () => ({
  acpReadThinkingEffort: vi.fn(async () => null),
  acpSaveThinkingEffort: vi.fn(),
}));

const { acpSaveThinkingEffort } = await import('../../../acp/providers');
const { refreshForAgent } = await import('../workflows/automations');
const { readAgentModels } = await import('../workflows/store');
const { keepAgent, removeAgent, setAgentModel } = await import('./agentModels');

const writer: MarketingAgent = {
  name: 'Writer',
  description: 'Writes',
  instructions: 'Write well.',
  path: '/agents/writer.md',
  builtIn: false,
};
const sonnet: Pick = {
  provider: 'claude-acp',
  model: 'sonnet',
  label: 'Sonnet',
  reasoning: true,
  recommended: false,
};
const chosen = { provider: 'claude-acp', model: 'sonnet' };

describe('the model of an agent', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    Object.assign(window, {
      electron: { brandyStoreRead: async () => null, brandyStoreWrite: async () => {} },
    });
    await setAgentModel('Writer', sonnet);
  });

  it('is kept, thinks, and reaches what is scheduled', async () => {
    expect(await readAgentModels()).toEqual({ Writer: chosen });
    expect(acpSaveThinkingEffort).toHaveBeenCalledWith('medium');
    expect(refreshForAgent).toHaveBeenCalledWith('Writer');
  });

  it('goes back to that of Brandy', async () => {
    await setAgentModel('Writer', null);
    expect(await readAgentModels()).toEqual({});
  });

  it('goes along with a new name', async () => {
    await keepAgent({ ...writer, name: 'Author' }, writer);
    expect(await readAgentModels()).toEqual({ Author: chosen });
    await removeAgent({ ...writer, name: 'Author' });
    expect(await readAgentModels()).toEqual({});
  });

  it('is what a thread and a scheduled task start with', () => {
    const settings = { goose_provider: 'claude-acp', goose_model: 'sonnet' };
    expect(agentRecipe(writer, 'Hi', chosen)).toMatchObject({ settings });
    expect(agentRecipe(writer, 'Hi')).not.toHaveProperty('settings');
    expect(scheduledTaskRecipe(writer, 'Hi', false, undefined, chosen)).toMatchObject({ settings });
  });
});
