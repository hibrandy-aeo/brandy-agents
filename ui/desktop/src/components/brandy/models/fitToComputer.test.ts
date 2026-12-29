import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fitTools } from './fitToComputer';

const engine = vi.hoisted(() => ({ on: {} as Record<string, boolean> }));
vi.mock('../../../acp/extensions', () => ({
  getConfiguredExtensions: async () => ({
    extensions: Object.entries(engine.on).map(([configKey, enabled]) => ({
      configKey,
      name: configKey,
      enabled,
    })),
  }),
  setConfigExtensionEnabled: async (key: string, on: boolean) => {
    engine.on[key] = on;
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  engine.on = { memory: true, summon: true, todo: true, apps: false };
});

describe('fitting a local model to the computer', () => {
  it('rests the extra tools and brings back only those with an online model', async () => {
    expect(await fitTools(true)).toBe(true);
    expect(engine.on).toEqual({ memory: true, summon: false, todo: false, apps: false });
    expect(await fitTools(false)).toBe(true);
    expect(engine.on).toEqual({ memory: true, summon: true, todo: true, apps: false });
  });

  it('leaves a tool on that the user turned back on', async () => {
    await fitTools(true);
    engine.on.summon = true;
    expect(await fitTools(true)).toBe(false);
    expect(engine.on.summon).toBe(true);
  });

  it('changes nothing for people who only use an online model', async () => {
    expect(await fitTools(false)).toBe(false);
    expect(engine.on.summon).toBe(true);
  });
});
