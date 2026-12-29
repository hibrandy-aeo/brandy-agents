import { describe, expect, it } from 'vitest';
import type { SessionExtension } from '../../../acp/session-extensions';
import type { FixedExtensionEntry } from '../../ConfigContext';
import { costText, folderName, share } from './text';
import { toolLine } from './toolLine';
import { jobTools } from './useJobTools';

const web = (name: string) =>
  ({ type: 'streamable_http', name, description: '', uri: 'https://x.test' }) as const;

describe('tools of a job', () => {
  const saved = [
    { ...web('Notion'), enabled: true, configKey: 'notion' },
    { type: 'builtin', name: 'apps', description: '', enabled: true, configKey: 'apps' },
    { type: 'stdio', name: 'memory', description: '', enabled: true, configKey: 'memory' },
    { type: 'builtin', name: 'developer', description: '', enabled: true, configKey: 'developer' },
  ] as FixedExtensionEntry[];

  it('lists connections and optional parts, never what the app needs itself', () => {
    const tools = jobTools(saved, [], (key) => key === 'notion');
    expect(tools.map(({ name, on }) => [name, on])).toEqual([
      ['Notion', true],
      ['Small apps', false],
    ]);
  });

  it('keeps a tool that only this job has', () => {
    const only = { ...web('Miro'), extensionKey: 'miro' } as SessionExtension;
    const [miro] = jobTools([], [only], () => true);
    expect(miro).toMatchObject({ key: 'miro', name: 'Miro', on: true });
    expect(miro.config).not.toHaveProperty('extensionKey');
  });
});

it('has plain words for a step that the engine could not read', () => {
  expect(toolLine('error').ask).toBe('finish this step');
});

describe('what an agent does in a browser', () => {
  it('reads as a sentence and does not call the browser a connected tool', () => {
    expect(toolLine('chrome__open', { url: 'https://www.linkedin.com/feed' })).toEqual({
      icon: 'globe',
      ask: 'open linkedin.com/feed in the browser',
      did: 'Opened linkedin.com/feed in the browser',
    });
    expect(toolLine('chrome__type', { tab: 1, ref: 'e4', text: 'New blend' }).did).toBe(
      'Typed “New blend” in the browser'
    );
    expect(toolLine('chrome__attach', { file: 'pictures/tea.png' }).did).toBe(
      'Added tea.png to the page'
    );
  });

  it('is listed with the optional parts of the app', () => {
    const chrome = { type: 'stdio', name: 'chrome', cmd: 'brandy-tools', enabled: true };
    const [part] = jobTools([chrome as FixedExtensionEntry], [], () => false);
    expect(part).toMatchObject({ key: 'chrome', name: 'Browser', on: false });
    expect(part.words).toContain('tabs of their own');
  });
});

describe('small words about a job', () => {
  it('names a folder on any system', () => {
    expect(folderName('C:\\Users\\Sam\\Tea shop\\')).toBe('Tea shop');
    expect(folderName('/home/sam/tea')).toBe('tea');
  });

  it('never shows an unknown price as zero', () => {
    expect(costText(null)).toBe('Not known for this model');
    expect(costText(0.004)).toBe('Under $0.01');
    expect(costText(1.5)).toBe('$1.50');
  });

  it('says when a share is small but not nothing', () => {
    expect([share(0, 100), share(1, 1000), share(42, 100)]).toEqual(['0%', 'Under 1%', '42%']);
  });
});
