import type { ModelStorage } from '../../brandy/api';
import { live } from './live';

const storage = live<ModelStorage | null>(null, () => {
  void refreshModelStorage();
  return () => {};
});

/** Where the local models are and which drives could hold them. Null until it is known. */
export const useModelStorage = storage.useValue;

export async function refreshModelStorage(): Promise<ModelStorage | null> {
  try {
    const state = await window.electron.brandy.models.state();
    storage.set(state);
    return state;
  } catch (error) {
    console.error('[Brandy] Could not read the drives:', error);
    return null;
  }
}
