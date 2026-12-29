import { useEffect } from 'react';
import { giveRole } from '../../../acp/notes';
import type { ChatPlace } from '../space/place';
import { useAgents } from '../useAgents';
import { useProjects, useSpace, useThreadNotes } from '../workflows/store';
import { leadRole, TEAM_ROLE } from './role';

/** Tells a chat again what it is for, since the team may have changed since it was made. */
export function useRole(sessionId: string, place: ChatPlace, loaded: boolean): void {
  const { agents } = useAgents();
  const { chats } = useSpace();
  const project = useProjects().projects.find(({ id }) => chats[id] === sessionId)?.name;
  const isTeam = !!useThreadNotes()[sessionId]?.lead;
  const leads = place === 'lead' && agents.length > 0;

  useEffect(() => {
    if (!loaded || !(leads || isTeam)) return;
    giveRole(sessionId, leads ? leadRole(agents, project) : TEAM_ROLE).catch((error) =>
      console.error('[Brandy] A chat did not get its role:', error)
    );
  }, [sessionId, loaded, leads, isTeam, agents, project]);
}
