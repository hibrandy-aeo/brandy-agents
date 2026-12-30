import { live } from '../live';
import { NO_BRAND, useBrands, useThreadNotes } from '../workflows/store';
import { useEveryThread } from '../threads/useThreads';

/** With a brand in the app, chats that belong to none are kept apart from its work. */
export const GENERAL = 'General chats';

const folder = live('', (set) => {
  void window.electron.brandy.generalFolder().then(set);
  return () => {};
});

export const useGeneralFolder = folder.useValue;

/** Chats of their own, without a main chat beside them. */
export function useIsGeneral(id: string | null | undefined): boolean {
  const { current } = useBrands();
  const note = useThreadNotes()[id ?? ''];
  const thread = useEveryThread().threads.find((one) => one.id === id);
  return !!id && !!current && (thread?.placeId ?? note?.brand) === NO_BRAND;
}
