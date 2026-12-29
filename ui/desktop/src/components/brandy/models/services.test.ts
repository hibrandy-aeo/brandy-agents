import { expect, it, vi } from 'vitest';
import { acpListSettingsProviderDetails } from '../../../acp/providers';
import type { ProviderDetails } from '../../../types/providers';
// First, as in the app: it and the list of services need each other.
import './claude';
import { billLine, planOf, refreshServices, serviceName } from './services';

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

it('says that Claude runs on the plan and is not billed on top', () => {
  const claude = service('claude-acp', true);
  expect(serviceName(claude)).toBe('Claude plan');
  expect(billLine(claude)).toBe('Uses the limits of your Claude plan.');
  expect(planOf('claude-acp')).toBe('Claude');
});
