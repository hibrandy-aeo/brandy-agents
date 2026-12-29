import { expect, it, vi } from 'vitest';
import type { Automation } from './types';

it('keeps what it is just writing when the window comes to the front', async () => {
  let file: unknown[] = [];
  let finish = () => {};
  Object.assign(window, {
    electron: {
      brandyStoreRead: async () => file,
      brandyStoreWrite: (_name: string, value: unknown[]) =>
        new Promise<void>((resolve) => {
          finish = () => {
            file = value;
            resolve();
          };
        }),
    },
  });
  const { listAutomations, putAutomation } = await import('./store');
  await listAutomations();
  const saving = putAutomation({ id: 'weekly', name: 'Weekly' } as Automation);
  await vi.waitFor(async () => expect(await listAutomations()).toHaveLength(1));
  window.dispatchEvent(new Event('focus'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(await listAutomations()).toHaveLength(1);
  finish();
  await saving;
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(await listAutomations()).toHaveLength(1);
});
