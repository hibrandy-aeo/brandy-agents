import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatAcpError } from '../../../acp/errors';
import { useAcpChatSessionSnapshot } from '../../../acp/chatSessionStore';
import { useChatContext } from '../../../contexts/ChatContext';
import type { LiveVoiceController } from '../../../liveVoice/useLiveVoice';
import ChatSessionsContainer from '../../ChatSessionsContainer';
import { StageRoom, usePapers } from '../space/stage';
import { setShownChats } from '../threads/status';
import { Btn } from '../ui';
import { useAssistant, useStoresReady } from '../workflows/store';
import { useBuddyChoice } from './BuddyModel';
import { startBuddy, tellBuddy } from './buddy';
import { Meet } from './Meet';
import { Side } from './Side';

/** The chat with Buddy, and beside it what needs the user. It stays mounted once it was opened. */
export function BuddyPage({
  shown,
  liveVoice,
}: {
  shown: boolean;
  liveVoice: LiveVoiceController;
}) {
  const { on, chat } = useAssistant();
  const ready = useStoresReady('assistant', 'agentModels', 'threads');
  const { setChat } = useChatContext()!;
  const [problem, setProblem] = useState('');
  const [room, setRoom] = useState<HTMLElement | null>(null);
  const papers = usePapers();
  const choice = useBuddyChoice();
  const session = useAcpChatSessionSnapshot(chat)?.session;
  const current =
    session?.provider_name && session.model_config?.model_name
      ? { provider: session.provider_name, model: session.model_config.model_name }
      : choice;

  const start = useCallback(() => {
    setProblem('');
    startBuddy().catch((error) => setProblem(formatAcpError(error)));
  }, []);
  useEffect(() => {
    if (ready && on && !chat && shown) start();
  }, [ready, on, chat, shown, start]);

  const loaded = !!session;
  useEffect(() => {
    if (!on || !chat || !loaded) return;
    tellBuddy(chat).catch((error) => console.error('[Brandy] Buddy did not get its notes:', error));
  }, [on, chat, loaded]);

  useEffect(() => {
    if (!shown || !on || !chat) return;
    setShownChats([chat]);
    return () => setShownChats([]);
  }, [shown, on, chat]);

  const sessions = useMemo(() => [{ sessionId: chat }], [chat]);

  if (!ready) return null;
  if (!on) return <Meet />;
  return (
    <StageRoom value={room}>
      <div className="b-buddy">
        <section className="b-buddy-chat" aria-label="Chat with Buddy">
          {chat && (
            <ChatSessionsContainer
              place="assistant"
              sessions={sessions}
              shown={chat}
              front={shown}
              setChat={setChat}
              liveVoice={liveVoice}
            />
          )}
          {problem && (
            <div className="b-page b-lost">
              <h1 className="b-h1">Buddy did not start</h1>
              <p className="b-lead">{problem}</p>
              <div className="b-act">
                <Btn look="ink" onClick={start}>
                  Try again
                </Btn>
              </div>
            </div>
          )}
        </section>
        <Side chat={chat} current={current} />
        {/* A long document opens over the list, never over the chat. */}
        <div ref={setRoom} className="b-stage-room b-buddy-paper" hidden={!papers.has(chat)} />
      </div>
    </StageRoom>
  );
}
