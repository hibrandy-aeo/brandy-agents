import { describe, expect, it, vi } from 'vitest';
import type { ModelStorage } from '../../../brandy/api';
import type { ConfigKey, ProviderDetails } from '../../../types/providers';
import { asClaudePicks } from './claude';
import type { Download } from './downloads';
import { driveLabel, drivesOf, roomAt, roomFor } from './place';
import { bestPick } from './modelList';
import { percentOf, progressLine, whyStopped } from './progress';
import { keyLabel, keyPage, mainKeys, tryService, wayOf, whyRefused } from './services';

const { supported, listed } = vi.hoisted(() => ({ supported: vi.fn(), listed: vi.fn() }));
vi.mock('../../../acp/providers', () => ({
  acpFetchSupportedModels: supported,
  acpListProviderModels: listed,
  acpGetProviderDetails: vi.fn(async (name: string) => ({ name })),
}));

const key = (name: string, rest: Partial<ConfigKey> = {}): ConfigKey => ({
  name,
  oauth_flow: false,
  required: true,
  secret: true,
  ...rest,
});

const service = (name: string, keys: ConfigKey[], rest: Partial<ProviderDetails> = {}) =>
  ({
    name,
    uses_acp: false,
    metadata: { display_name: name, description: '', config_keys: keys, model_doc_link: '' },
    ...rest,
  }) as ProviderDetails;

describe('AI services', () => {
  it('knows how each one is connected', () => {
    expect(wayOf(service('anthropic', [key('ANTHROPIC_API_KEY')]))).toBe('key');
    expect(wayOf(service('x', [key('X', { oauth_flow: true })]))).toBe('account');
    expect(wayOf(service('claude-acp', [], { uses_acp: true }))).toBe('app');
  });

  it('asks only for what is needed, in plain words', () => {
    const azure = service('azure_openai', [
      key('AZURE_OPENAI_API_KEY'),
      key('AZURE_OPENAI_ENDPOINT', { secret: false }),
      key('AZURE_OPENAI_DEPLOYMENT_NAME', { secret: false }),
      key('AZURE_OPENAI_API_VERSION', { secret: false, default: '1' }),
    ]);
    expect(mainKeys(azure).map((one) => keyLabel(one, azure))).toEqual([
      'Key',
      'Address',
      'Deployment name',
    ]);
    const studio = service('lmstudio', [
      key('LMSTUDIO_API_KEY', { required: false, primary: true }),
      key('LMSTUDIO_HOST', { required: false, primary: true, secret: false, default: 'http' }),
    ]);
    expect(mainKeys(studio).map((one) => keyLabel(one, studio))).toEqual(['Address']);
    expect(keyPage(service('anthropic', []))).toMatch(/^https:\/\/platform\.claude\.com/);
  });

  it('starts a new service with its own first choice, under the name that people know', async () => {
    const metadata = { default_model: 'fast-1', known_models: [] };
    listed.mockResolvedValue([
      { id: 'large-1', name: 'Large', recommended: true },
      { id: 'fast-1', name: 'Fast', reasoning: true },
    ]);
    expect(await bestPick({ name: 'x', metadata } as unknown as ProviderDetails)).toMatchObject({
      model: 'fast-1',
      label: 'Fast',
      reasoning: true,
    });
    const program = { name: 'codex-acp', uses_acp: true, metadata };
    listed.mockClear();
    expect(await bestPick(program as unknown as ProviderDetails)).toMatchObject({
      model: 'fast-1',
      label: 'fast-1',
    });
    const claude = { name: 'claude-acp', uses_acp: true, metadata };
    expect(await bestPick(claude as unknown as ProviderDetails)).toMatchObject({ model: 'opus' });
    expect(listed).not.toHaveBeenCalled();
  });

  it('names the short names of Claude Code, which are the newest models, and puts them first', () => {
    const picks = ['claude-opus-5', 'default', 'sonnet', 'opus'].map((model) => ({
      provider: 'claude-acp',
      model,
      label: model,
      reasoning: true,
      recommended: model === 'claude-opus-5',
    }));
    expect(asClaudePicks(picks).map(({ label, recommended }) => [label, recommended])).toEqual([
      ['Claude Opus', true],
      ['Claude Sonnet', true],
      ['Claude chooses', false],
      ['claude-opus-5', false],
    ]);
    expect(asClaudePicks([picks[0]])).toEqual([picks[0]]);
    const names = { default: 'Default', opus: 'Opus 5.6', sonnet: 'Sonnet' };
    expect(
      asClaudePicks(picks, names)
        .map(({ label }) => label)
        .slice(0, 3)
    ).toEqual(['Claude Opus 5.6', 'Claude Sonnet', 'Claude chooses']);
  });

  it('refuses a key that the service refuses', async () => {
    const keyRefusal = vi.fn().mockResolvedValue('401: no such user');
    Object.assign(window.electron, { brandy: { keyRefusal } });
    const router = service('openrouter', [key('OPENROUTER_API_KEY')]);
    await expect(tryService(router, 'wrong')).rejects.toThrow('401');
    expect(supported).not.toHaveBeenCalled();

    keyRefusal.mockResolvedValue(null);
    await expect(tryService(router, 'right')).resolves.toEqual({ name: 'openrouter' });
  });

  it('says why it did not work', () => {
    const openai = service('openai', []);
    expect(whyRefused(openai, 'Status: 401')).toContain('copied the whole key');
    expect(whyRefused(openai, '429 insufficient_quota')).toContain('no credit left');
    expect(whyRefused(openai, 'dns error')).toContain('internet connection');
    expect(whyRefused(service('ollama', []), 'error sending request')).toContain('Open it');
  });
});

describe('where models live', () => {
  const drive = (id: string, dir: string) => ({ id, dir, free: 100e9, total: 500e9, label: id });
  const storage = {
    dir: 'C:\\own',
    drive: 'C:',
    used: 6e9,
    unfinished: 1e9,
    free: 100e9,
    drives: [drive('C:', 'C:\\Brandy Agents\\Models'), drive('D:', 'D:\\Brandy Agents\\Models')],
  } as unknown as ModelStorage;

  it('counts the models that move along', () => {
    const [here, other] = drivesOf(storage);
    expect(here.dir).toBe('C:\\own');
    expect(roomAt(storage, here, 2e9)).toBe(roomFor(2e9));
    expect(roomAt(storage, other, 2e9)).toBe(roomFor(2e9) + 5e9);
    expect(driveLabel('D:')).toBe('D:');
  });
});

describe('download progress', () => {
  const download = (progress: Download['progress'], error = '') =>
    ({ size: 3e9, progress, error }) as Download;

  it('says how far it is and how long it takes', () => {
    const half = download({ step: 'downloading', done: 1.5e9, total: 3e9, speed: 5e6 });
    expect(percentOf(half)).toBe(50);
    expect(progressLine(half)).toBe('1.5 GB of 3.0 GB, about 5 minutes left');
    expect(progressLine(download(null))).toBe('Starting');
    expect(progressLine(download({ step: 'waiting', done: 1e9, total: 3e9, speed: 0 }))).toContain(
      'trying again'
    );
  });

  it('says what helps when it stopped', () => {
    expect(whyStopped(download(null, '403'))).toContain('Pick another one');
    expect(whyStopped(download(null, 'fetch failed'))).toContain('goes on from where it was');
  });
});
