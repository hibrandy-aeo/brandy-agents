import { useEffect, useRef } from 'react';
import BaseChat from './BaseChat';
import type { ChatPlace } from './brandy/space/place';
import { ChatType } from '../types/chat';
import { UserInput } from '../types/message';
import { subscribeToAcpRecovery } from '../acp/acpConnection';
import { acpChatSessionController } from '../acp/chatSessionController';
import type { LiveVoiceController } from '../liveVoice/useLiveVoice';

export interface ActiveSession {
  sessionId: string;
  initialMessage?: UserInput;
}

interface ChatSessionsContainerProps {
  setChat: (chat: ChatType) => void;
  sessions: ActiveSession[];
  /** The one on screen. The others go on working behind it. */
  shown: string | null;
  /** Typing, voice and the open document belong to the shown chat, not to one beside it. */
  front: boolean;
  place: ChatPlace;
  liveVoice: LiveVoiceController;
}

/** Keeps every open chat of one place mounted, so that all of them can work at the same time. */
export default function ChatSessionsContainer({
  setChat,
  sessions,
  shown,
  front,
  place,
  liveVoice,
}: ChatSessionsContainerProps) {
  const sessionIdsRef = useRef<string[]>([]);
  sessionIdsRef.current = sessions.map((session) => session.sessionId);

  useEffect(() => {
    return subscribeToAcpRecovery((recovering) => {
      if (recovering) {
        return;
      }
      for (const sessionId of sessionIdsRef.current) {
        void acpChatSessionController.restoreSession(sessionId);
      }
    });
  }, []);

  return sessions.map(({ sessionId, initialMessage }) => (
    <div
      key={sessionId}
      className="b-chat"
      hidden={sessionId !== shown}
      data-session-id={sessionId}
    >
      <BaseChat
        setChat={setChat}
        sessionId={sessionId}
        initialMessage={initialMessage}
        isActiveSession={front && sessionId === shown}
        place={place}
        liveVoice={liveVoice}
      />
    </div>
  ));
}
