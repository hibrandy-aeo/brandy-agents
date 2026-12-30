import { useMemo, type RefObject } from 'react';
import { ChatState } from '../../../types/chatState';
import { createUserMessage, type Message, type UserInput } from '../../../types/message';
import ChatInput from '../../ChatInput';
import MessageList from '../../MessageList';
import { chatTitle, type MarketingAgent } from '../agents';
import { Spark } from '../ui';
import { LeadHead } from './LeadHead';
import type { ChatPlace } from './place';
import { ThreadHead } from './ThreadHead';

const isFromUser = (message: Message) => message.role === 'user';
const NO_VOICE = {
  availability: null,
  phase: 'idle' as const,
  muted: false,
  activeInAnotherSession: false,
  start: async () => {},
  stop: async () => {},
  toggleMute: () => {},
};

/** Looks like the chat with its first message in it, from the moment the user sends it. */
export function OpeningChat({
  place,
  message,
  general,
  agent,
  workingDir,
  typed,
  onSend,
}: {
  place: ChatPlace;
  message: UserInput;
  general: boolean;
  agent: MarketingAgent | null;
  workingDir: string;
  /** What the user writes meanwhile. */
  typed: RefObject<string>;
  onSend: (message: UserInput) => void;
}) {
  const messages = useMemo(() => [createUserMessage(message.msg, message.images)], [message]);
  return (
    <div className="b-page b-runview">
      {place === 'lead' ? (
        <LeadHead />
      ) : (
        <ThreadHead title={chatTitle(message.msg)} agent={agent?.name ?? ''} alone={general} />
      )}
      <section className="b-log" aria-label="Conversation">
        <div className="b-scroll b-opening">
          <div className="b-log-in">
            <div className="b-talk">
              <MessageList
                messages={messages}
                agent={agent?.name}
                sessionId=""
                isUserMessage={isFromUser}
                isStreamingMessage
              />
              <div className="b-live" role="status">
                <p>
                  <Spark className="b-at-work" />
                  <span>Thinking</span>
                </p>
              </div>
            </div>
          </div>
        </div>
        <ChatInput
          place={place}
          sessionId=""
          front
          draftRef={typed}
          handleSubmit={onSend}
          chatState={ChatState.Idle}
          hasActiveRun={false}
          totalTokens={0}
          droppedFiles={[]}
          messages={messages}
          disableAnimation
          workingDir={workingDir}
          onWorkingDirChange={() => {}}
          placeholder={`Reply to ${agent?.name ?? 'Brandy'}`}
          liveVoice={NO_VOICE}
        />
      </section>
    </div>
  );
}
