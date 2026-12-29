import { useCallback, useEffect, useRef } from 'react';
import { ChatState } from '../../../types/chatState';
import type { Message } from '../../../types/message';
import { endsUnanswered, mayNudge, NUDGE } from './unanswered';

/** Local jobs take minutes and nobody watches them, so a job that stops halfway is asked to go on. */
export function useNudge({
  messages,
  chatState,
  canNudge,
  submit,
  stop,
}: {
  messages: Message[];
  chatState: ChatState;
  canNudge: boolean;
  submit: (text: string) => void;
  stop: () => void;
}) {
  const worked = useRef(false);
  const stopped = useRef(false);
  const unanswered = canNudge && chatState === ChatState.Idle && endsUnanswered(messages);

  useEffect(() => {
    // Opening an old job is not work, so it must not set the job going again.
    if (chatState === ChatState.LoadingConversation) return;
    if (chatState !== ChatState.Idle) {
      if (!worked.current) stopped.current = false;
      worked.current = true;
      return;
    }
    if (!worked.current) return;
    worked.current = false;
    if (unanswered && !stopped.current && mayNudge(messages)) submit(NUDGE);
  }, [chatState, unanswered, messages, submit]);

  return {
    unanswered,
    nudge: useCallback(() => submit(NUDGE), [submit]),
    stop: useCallback(() => {
      stopped.current = true;
      stop();
    }, [stop]),
  };
}
