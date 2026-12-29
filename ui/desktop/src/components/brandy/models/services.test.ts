import { expect, it, vi } from 'vitest';
import { acpListSettingsProviderDetails } from '../../../acp/providers';
import type { ProviderDetails } from '../../../types/providers';
import { refreshServices } from './services';

vi.mock('../../../acp/providers', () => ({ acpListSettingsProviderDetails: vi.fn() }));

const service = (name: string, uses_acp = false, is_configured = true) =>
  ({ name, uses_acp, is_configured, metadata: { display_name: name } }) as ProviderDetails;

it('offers no agent of others whose steps would pass our guardrails by', async () => {
  const out = { step: 'out', doing: null, models: [], email: '', plan: '' };
  Object.assign(window.electron.brandy, {
    serviceFacts: async () => ({}),
    chatgpt: { state: async () => out },
    claude: { state: async () => out },
    plans: { states: async () => ({ gemini: out, grok: out }) },
    cloud: { state: async () => out },
  });
  vi.mocked(acpListSettingsProviderDetails).mockResolvedValue([
    service('anthropic'),
    service('claude-acp', true),
    service('codex-acp', true),
    service('amp-acp', true),
    service('cursor-agent'),
    service('gemini_oauth', false, false),
  ]);
  const names = (await refreshServices()).map(({ name }) => name);
  expect(names.sort()).toEqual(['anthropic', 'claude-acp', 'codex-acp']);
});
