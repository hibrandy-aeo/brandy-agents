import { useEffect, useEffectEvent } from 'react';
import { formatAcpError } from '../../../acp/errors';
import type { TeamRequest } from '../../../brandy/api';
import { AppEvents } from '../../../constants/events';
import { useConfig } from '../../ConfigContext';
import { answerBuddy, isForBuddy } from '../assistant/work';
import { forgetThread } from '../workflows/store';
import { onThreadFinished } from './status';
import { answerLead, answerWaiting, leadsHere, onFinished } from './team';

/** Does what the main chat asks of its team, and brings the results back to it. */
export function TeamHost() {
  const { extensionsList } = useConfig();

  const answer = useEffectEvent(async (request: TeamRequest) => {
    if (!leadsHere(request.session)) return;
    const answered = isForBuddy(request)
      ? answerBuddy(request)
      : answerLead(request, extensionsList);
    const reply = await answered.catch((error) => ({
      problem: formatAcpError(error),
    }));
    await window.electron.brandy.team.answer(request.id, reply);
  });

  useEffect(() => window.electron.brandy.team.onRequest((request) => void answer(request)), []);
  useEffect(() => onThreadFinished(onFinished), []);

  useEffect(() => {
    const onDeleted = async (event: Event) => {
      const { sessionId } = (event as CustomEvent<{ sessionId: string }>).detail;
      await answerWaiting(sessionId, true);
      await forgetThread(sessionId);
    };
    window.addEventListener(AppEvents.SESSION_DELETED, onDeleted);
    return () => window.removeEventListener(AppEvents.SESSION_DELETED, onDeleted);
  }, []);

  return null;
}
