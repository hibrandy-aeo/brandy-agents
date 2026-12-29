import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { threadPath } from '../space/chat';
import { useHere } from '../space/here';
import { useOpen } from '../space/useOpen';
import { openPlace } from '../workflows/store';
import type { LibraryItem } from './items';

/** Opens a file or a chat where it belongs, which can be another brand or project. */
export function useOpenItem(items: LibraryItem[]) {
  const navigate = useNavigate();
  const openLarge = useOpen();
  const { placeId } = useHere();
  return useCallback(
    async (item: LibraryItem) => {
      const owner = item.made?.placeId ?? item.thread?.placeId;
      if (owner && owner !== placeId) await openPlace(owner);
      if (item.thread) {
        navigate(threadPath(item.thread.id));
        return;
      }
      const beside = items.flatMap(({ made }) => (made?.placeId === owner && made ? [made] : []));
      openLarge(
        beside.map(({ exhibit }) => exhibit),
        item.id,
        item.made!.session
      );
    },
    [items, navigate, openLarge, placeId]
  );
}
