import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { threadPath } from './chat';
import { useHere } from './here';
import { openStage, type Exhibit } from './stage';

/** Opens something in large, beside the thread it was made in. */
export function useOpen() {
  const navigate = useNavigate();
  const { chats } = useHere();

  return useCallback(
    (exhibits: Exhibit[], id: string, session: string | null = null) => {
      const thread = session && !Object.values(chats).includes(session) ? session : null;
      openStage(thread, exhibits, id);
      void navigate(thread ? threadPath(thread) : '/');
    },
    [navigate, chats]
  );
}
