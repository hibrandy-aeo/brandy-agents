import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../sessions';
import type { ExtensionConfig } from '../types/extensions';
import type { Session } from '../types/session';
import type { FixedExtensionEntry } from '../components/ConfigContext';
import type { GooseExtension, GooseExtensionEntry } from '@aaif/goose-acp-client';
import { getConfiguredGooseExtensions } from '../acp/extensions';
import { acpChatSessionController } from '../acp/chatSessionController';
import { encodeRecipe } from '../acp/recipe';

vi.mock('../acp/extensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../acp/extensions')>();
  return {
    ...actual,
    getConfiguredGooseExtensions: vi.fn(),
  };
});

vi.mock('../acp/chatSessionController', () => ({
  acpChatSessionController: {
    createSession: vi.fn(),
  },
}));

vi.mock('../acp/recipe', () => ({
  encodeRecipe: vi.fn(async () => 'encoded'),
}));

const testSession: Session = {
  id: 'session-1',
  name: 'untitled',
  message_count: 0,
  created_at: '2026-06-19T00:00:00.000Z',
  updated_at: '2026-06-19T00:00:00.000Z',
  working_dir: '/tmp',
  extension_data: { active: [], installed: [] },
};

const extensionConfig = (name: string): ExtensionConfig => ({
  name,
  type: 'builtin',
  description: `${name} extension`,
});

const configuredExtension = (name: string, enabled: boolean): FixedExtensionEntry => ({
  ...extensionConfig(name),
  enabled,
});

const gooseExtension = (name: string): GooseExtension => ({
  type: 'builtin',
  name,
  description: `${name} extension`,
});

const gooseExtensionEntry = (name: string): GooseExtensionEntry => ({
  extension: gooseExtension(name),
  enabled: true,
});

const mockedGetConfiguredGooseExtensions = vi.mocked(getConfiguredGooseExtensions);
const mockedCreateAcpSession = vi.mocked(acpChatSessionController.createSession);

describe('createSession ACP session extensions', () => {
  beforeEach(() => {
    mockedGetConfiguredGooseExtensions.mockReset();
    mockedGetConfiguredGooseExtensions.mockResolvedValue([
      gooseExtensionEntry('developer'),
      gooseExtensionEntry('memory'),
    ]);
    mockedCreateAcpSession.mockReset();
    mockedCreateAcpSession.mockResolvedValue(testSession);
  });

  it('sends non-empty extension configs as ACP session extensions', async () => {
    await createSession('/tmp', {
      extensionConfigs: [extensionConfig('developer')],
    });

    expect(mockedGetConfiguredGooseExtensions).toHaveBeenCalledOnce();
    expect(mockedCreateAcpSession).toHaveBeenCalledWith('/tmp', [gooseExtension('developer')], {
      recipeDeeplink: undefined,
    });
  });

  it('sends an explicitly empty selection as an empty list, not as "unspecified"', async () => {
    await createSession('/tmp', {
      extensionConfigs: [],
      allExtensions: [configuredExtension('developer', true), configuredExtension('memory', false)],
    });

    expect(mockedGetConfiguredGooseExtensions).not.toHaveBeenCalled();
    expect(mockedCreateAcpSession).toHaveBeenCalledWith('/tmp', [], { recipeDeeplink: undefined });
  });

  it('leaves the set unspecified when no configured extensions are enabled', async () => {
    await createSession('/tmp', {
      allExtensions: [configuredExtension('developer', false)],
    });

    expect(mockedGetConfiguredGooseExtensions).not.toHaveBeenCalled();
    expect(mockedCreateAcpSession).toHaveBeenCalledWith('/tmp', undefined, {
      recipeDeeplink: undefined,
    });
  });

  it('leaves the set unspecified while the configured extensions are still loading', async () => {
    await createSession('/tmp', { allExtensions: [] });

    expect(mockedCreateAcpSession).toHaveBeenCalledWith('/tmp', undefined, {
      recipeDeeplink: undefined,
    });
  });

  it('sends the agent that leads the job', async () => {
    const agentRecipe = {
      version: '1.0.0',
      title: 'SEO Agent',
      description: 'Finds what to fix',
      instructions: 'You are the SEO Agent.',
    };
    await createSession('/tmp', { agentRecipe });

    expect(encodeRecipe).toHaveBeenCalledWith(agentRecipe);
    expect(mockedCreateAcpSession).toHaveBeenCalledWith('/tmp', undefined, {
      recipeDeeplink: 'encoded',
    });
  });
});
