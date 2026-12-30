import { AppEvents } from '../constants/events';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defineMessages, useIntl } from '../i18n';
import { useLocation, useNavigate } from 'react-router';
import { createPortal } from 'react-dom';
import { SearchView } from './conversation/SearchView';
import MessageList from './MessageList';
import ChatInput from './ChatInput';
import { SubagentSessionNotice } from './SubagentSessionNotice';
import { ScrollArea, ScrollAreaHandle } from './ui/scroll-area';
import { useFileDrop } from '../hooks/useFileDrop';
import { ChatState } from '../types/chatState';
import { ChatType } from '../types/chat';
import { useChatSession } from '../hooks/useChatSession';
import { acpUpdateWorkingDir } from '../acp/sessions';
import { useNavigation } from '../hooks/useNavigation';
import { agentNameFromRecipe } from './brandy/agents';
import type { Recipe } from '../recipe';
import RecipeActivities from './recipes/RecipeActivities';
import { appearance } from './brandy/appearance';
import { JumpToEnd, JumpToNew } from './brandy/job/Jump';
import { LiveLine } from './brandy/job/LiveLine';
import { Paper } from './brandy/job/Paper';
import { QuoteButton } from './brandy/job/QuoteButton';
import { ResultsProvider } from './brandy/job/results';
import { Question } from './brandy/job/Question';
import { RunBar } from './brandy/job/RunBar';
import { RunSteps } from './brandy/job/RunSteps';
import { StandIn } from './brandy/job/StandIn';
import { isLong } from './brandy/job/documents';
import { whyNotOpened } from './brandy/job/trouble';
import { useJobPage } from './brandy/job/useJobPage';
import { NUDGE } from './brandy/job/unanswered';
import { TalkProvider } from './brandy/job/talk';
import { useNudge } from './brandy/job/useNudge';
import { useRunControl } from './brandy/job/useRunControl';
import { agentLabel } from './brandy/workflows/compile';
import { useSavedResults } from './brandy/job/useSavedResults';
import { Btn, Face } from './brandy/ui';
import { useHere } from './brandy/space/here';
import { BuddyHead } from './brandy/assistant/BuddyHead';
import { BuddyStart } from './brandy/assistant/BuddyStart';
import { startOver } from './brandy/assistant/buddy';
import { LeadHead } from './brandy/space/LeadHead';
import { forgetOpening, openingOf } from './brandy/space/opening';
import type { ChatPlace } from './brandy/space/place';
import { setPaperOpen, useStageRoom } from './brandy/space/stage';
import { ThreadHead } from './brandy/space/ThreadHead';
import { DueReminders } from './brandy/reminders/DueReminders';
import { useMail } from './brandy/threads/mail';
import { lastAnswer } from './brandy/job/retry';
import { isFromTeam } from './brandy/threads/role';
import { isOnThisComputer } from './brandy/modelNames';
import { forgetNews, noteStopped, useNewSince } from './brandy/threads/status';
import { parseUpdate } from './brandy/threads/update';
import { useRole } from './brandy/threads/useRole';
import { GoOn } from './brandy/threads/GoOn';
import { GO_ON, isLeftOver } from './brandy/threads/leftOver';
import { WaitsForTurn } from './brandy/threads/WaitsForTurn';
import { setMainChat, useThreadNotes } from './brandy/workflows/store';
import {
  createUserMessage,
  getTextAndImageContent,
  imageDataFromMessage,
  type ImageData,
  type Message,
  type UserInput,
} from '../types/message';
import { useAutoSubmit } from '../hooks/useAutoSubmit';
import { isAcpRecovering, subscribeToAcpRecovery } from '../acp/acpConnection';
import type { LiveVoiceAvailabilityResponse_unstable } from '@aaif/goose-acp-client';
import { acpGetLiveVoiceAvailability } from '../acp/liveVoice';
import type { LiveVoiceController } from '../liveVoice/useLiveVoice';

const NEW_LIVE_VOICE_GREETING = 'Hello! What can I help you with?';

const i18n = defineMessages({
  failedToLoadSession: {
    id: 'baseChat.failedToLoadSession',
    defaultMessage: 'This conversation did not open',
  },
  retry: {
    id: 'baseChat.retry',
    defaultMessage: 'Try again',
  },
  reconnecting: {
    id: 'baseChat.reconnecting',
    defaultMessage: 'The app lost touch with its engine and is connecting again…',
  },
});

const isUserMessage = (message: Message) => message.role === 'user';

interface BaseChatProps {
  setChat: (chat: ChatType) => void;
  sessionId: string;
  /** The one chat that has the keyboard, the voice and the open document. */
  isActiveSession: boolean;
  place: ChatPlace;
  initialMessage?: UserInput;
  liveVoice: LiveVoiceController;
}

export default function BaseChat({
  setChat,
  sessionId,
  initialMessage,
  isActiveSession,
  place,
  liveVoice,
}: BaseChatProps) {
  const intl = useIntl();
  const location = useLocation();
  const navigate = useNavigate();
  const scrollRef = useRef<ScrollAreaHandle>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const disableAnimation = location.state?.disableAnimation || false;
  const shouldStartLiveVoice = location.state?.startLiveVoice === true;
  const [acpRecovering, setAcpRecovering] = useState(isAcpRecovering);
  const [liveVoiceAvailability, setLiveVoiceAvailability] =
    useState<LiveVoiceAvailabilityResponse_unstable | null>(null);
  const setView = useNavigation();
  const stageRoom = useStageRoom();
  const { placeId } = useHere();
  const {
    activeSessionId: activeLiveVoiceSessionId,
    liveVoiceSessionId,
    start: startSharedLiveVoice,
  } = liveVoice;
  const ownsLiveVoice = liveVoiceSessionId === sessionId;
  const liveVoiceActiveInAnotherSession =
    activeLiveVoiceSessionId !== null && activeLiveVoiceSessionId !== sessionId;
  const startLiveVoice = useCallback(
    async (initialCommentary?: string) => {
      if (activeLiveVoiceSessionId && activeLiveVoiceSessionId !== sessionId) {
        setView('pair', { resumeSessionId: activeLiveVoiceSessionId });
        return;
      }
      await startSharedLiveVoice(sessionId, initialCommentary);
    },
    [activeLiveVoiceSessionId, sessionId, setView, startSharedLiveVoice]
  );
  const { droppedFiles, setDroppedFiles, handleDrop, handleDragOver } = useFileDrop();
  const onStreamFinish = useCallback(() => {}, []);

  const [quote, setQuote] = useState<string | null>(null);
  const dropQuote = useCallback(() => setQuote(null), []);
  const workRef = useRef<HTMLDivElement>(null);

  useEffect(() => subscribeToAcpRecovery(setAcpRecovering), []);

  const {
    session,
    messages,
    chatState,
    progressMessage,
    updateSession,
    handleSubmit,
    onSteerQueuedMessage,
    submitElicitationResponse,
    stopStreaming,
    retrySessionLoad,
    refreshSession,
    sessionLoadError,
    tokenState,
    notifications: toolCallNotifications,
    pauseQueueOnStop,
    queueProcessingBlocked,
    hasActiveRun,
    onMessageUpdate,
  } = useChatSession({
    sessionId,
    onStreamFinish,
  });
  const appendToChat = useCallback(
    (text: string) => handleSubmit({ msg: text, images: [] }),
    [handleSubmit]
  );

  const newSince = useNewSince(sessionId);
  /** How many messages there were when the user went up to read. Null at the end of the chat. */
  const [leftAt, setLeftAt] = useState<number | null>(null);
  const messageCount = useRef(0);
  messageCount.current = messages.length;
  const onScrollChange = useCallback(
    (atEnd: boolean) => setLeftAt(atEnd ? null : messageCount.current),
    []
  );
  const send = useCallback(
    (input: UserInput) => {
      forgetNews(sessionId);
      if (appearance.get().jumpToEnd) scrollRef.current?.scrollToBottom();
      return handleSubmit(input);
    },
    [handleSubmit, sessionId]
  );
  const startThread = useCallback(
    (quote: string) => navigate('/pair', { state: { quote } }),
    [navigate]
  );

  const sessionLoaded = session !== undefined;
  const isSubagentSession = session?.session_type === 'sub_agent';
  const liveVoiceChatBusy = chatState !== ChatState.Idle;

  useEffect(() => {
    if (!isActiveSession || !shouldStartLiveVoice || liveVoiceAvailability === null) {
      return;
    }

    if (liveVoiceAvailability.status === 'ready') {
      void startLiveVoice(NEW_LIVE_VOICE_GREETING);
    }

    navigate(location, {
      replace: true,
      state: { ...location.state, startLiveVoice: undefined },
    });
  }, [
    isActiveSession,
    shouldStartLiveVoice,
    liveVoiceAvailability,
    startLiveVoice,
    location,
    navigate,
  ]);

  useEffect(() => {
    if (!isActiveSession || !sessionLoaded || acpRecovering || liveVoiceActiveInAnotherSession) {
      setLiveVoiceAvailability(null);
      return;
    }

    let current = true;
    setLiveVoiceAvailability(null);
    void acpGetLiveVoiceAvailability(sessionId).then(
      (response) => {
        if (current) {
          setLiveVoiceAvailability(response);
        }
      },
      () => {
        if (current) {
          setLiveVoiceAvailability(null);
        }
      }
    );
    return () => {
      current = false;
    };
  }, [
    acpRecovering,
    hasActiveRun,
    isActiveSession,
    liveVoice.phase,
    liveVoiceActiveInAnotherSession,
    liveVoiceChatBusy,
    session?.goose_mode,
    sessionId,
    sessionLoaded,
  ]);

  const handleWorkingDirChange = useCallback(
    async (newDir: string) => {
      if (!session) {
        throw new Error('Cannot update working directory before ACP session is loaded');
      }
      await acpUpdateWorkingDir(session.id, newDir);
      updateSession((currentSession) => ({ ...currentSession, working_dir: newDir }));
    },
    [session, updateSession]
  );

  const [opened, setOpened] = useState(() => openingOf(sessionId));
  const [typedBefore] = useState(opened?.typed ?? '');
  const first = opened?.message ?? initialMessage;
  /** Its first message is on the way to the engine, and on screen since the user sent it. */
  const opening = !!first && messages.length === 0 && !sessionLoadError;
  const shownMessages = useMemo(
    () => (opening ? [createUserMessage(first.msg, first.images)] : messages),
    [opening, first, messages]
  );
  useEffect(() => {
    if (!opened || opening) return;
    forgetOpening(sessionId);
    setOpened(null);
  }, [opened, opening, sessionId]);

  const recipe = session?.recipe as Recipe | null | undefined;

  useRole(sessionId, place, sessionLoaded);
  useMail(
    sessionId,
    sessionLoaded &&
      chatState === ChatState.Idle &&
      !hasActiveRun &&
      !acpRecovering &&
      !initialMessage,
    handleSubmit
  );

  useAutoSubmit({
    sessionId,
    session,
    messages,
    chatState,
    initialMessage,
    canAutoSubmit: !acpRecovering,
    handleSubmit,
  });

  useEffect(() => {
    let streamState: 'idle' | 'loading' | 'streaming' | 'error' = 'idle';
    if (chatState === ChatState.LoadingConversation) {
      streamState = 'loading';
    } else if (
      chatState === ChatState.Streaming ||
      chatState === ChatState.Thinking ||
      chatState === ChatState.Compacting
    ) {
      streamState = 'streaming';
    } else if (sessionLoadError) {
      streamState = 'error';
    }

    window.dispatchEvent(
      new CustomEvent(AppEvents.SESSION_STATUS_UPDATE, {
        detail: {
          sessionId,
          streamState,
          messageCount: messages.length,
          waiting: chatState === ChatState.WaitingForUserInput,
        },
      })
    );
  }, [sessionId, chatState, messages.length, sessionLoadError]);

  // Generate command history from user messages (most recent first)
  const commandHistory = useMemo(() => {
    return messages
      .reduce<string[]>((history, message) => {
        if (message.role === 'user') {
          const text = getTextAndImageContent(message).textContent.trim();
          if (text && text !== NUDGE && text !== GO_ON && !parseUpdate(text) && !isFromTeam(text)) {
            history.push(text);
          }
        }
        return history;
      }, [])
      .reverse();
  }, [messages]);

  const sessionModel = session?.model_config?.model_name ?? null;
  const sessionProvider = session?.provider_name ?? null;

  // Track if this is the initial render for session resuming
  const initialRenderRef = useRef(true);

  // Auto-scroll when messages are loaded (for session resuming)
  const handleRenderingComplete = React.useCallback(() => {
    // Only force scroll on the very first render
    if (initialRenderRef.current && messages.length > 0) {
      initialRenderRef.current = false;
      if (scrollRef.current?.scrollToBottom) {
        scrollRef.current.scrollToBottom();
      }
    } else if (scrollRef.current?.isFollowing) {
      if (scrollRef.current?.scrollToBottom) {
        scrollRef.current.scrollToBottom();
      }
    }
  }, [messages.length]);

  // Listen for global scroll-to-bottom requests (e.g., from MCP App message actions)
  useEffect(() => {
    const handleGlobalScrollRequest = () => {
      // Add a small delay to ensure content has been rendered
      setTimeout(() => {
        if (scrollRef.current?.scrollToBottom) {
          scrollRef.current.scrollToBottom();
        }
      }, 200);
    };

    window.addEventListener(AppEvents.SCROLL_CHAT_TO_BOTTOM, handleGlobalScrollRequest);
    return () =>
      window.removeEventListener(AppEvents.SCROLL_CHAT_TO_BOTTOM, handleGlobalScrollRequest);
  }, []);

  useEffect(() => {
    if (
      isActiveSession &&
      sessionId &&
      chatInputRef.current &&
      chatState !== ChatState.LoadingConversation
    ) {
      const timeoutId = setTimeout(() => {
        chatInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timeoutId);
    }
    return undefined;
  }, [isActiveSession, sessionId, chatState]);

  useEffect(() => {
    const handleSessionForked = (event: Event) => {
      const customEvent = event as CustomEvent<{
        newSessionId: string;
        shouldStartAgent: boolean;
        editedMessage: string;
        editedImages: ImageData[];
      }>;
      window.dispatchEvent(new CustomEvent(AppEvents.SESSION_CREATED));
      const { newSessionId, shouldStartAgent, editedMessage, editedImages } = customEvent.detail;

      const params = new URLSearchParams();
      params.set('resumeSessionId', newSessionId);
      if (shouldStartAgent) {
        params.set('shouldStartAgent', 'true');
      }

      navigate(`/pair?${params.toString()}`, {
        state: {
          disableAnimation: true,
          initialMessage: { msg: editedMessage, images: editedImages },
        },
      });
    };

    window.addEventListener(AppEvents.SESSION_FORKED, handleSessionForked);

    return () => {
      window.removeEventListener(AppEvents.SESSION_FORKED, handleSessionForked);
    };
  }, [location.pathname, navigate]);

  const lastSetNameRef = useRef<string>('');

  useEffect(() => {
    const currentSessionName = session?.name;
    if (currentSessionName && currentSessionName !== lastSetNameRef.current) {
      lastSetNameRef.current = currentSessionName;
      setChat({
        messages,
        recipe,
        sessionId,
        name: currentSessionName,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.name, setChat]);

  const initialPrompt = messages.length === 0 ? (recipe?.prompt ?? '') : '';

  const busy = chatState !== ChatState.Idle;
  /** The conversation is on screen already while the engine still starts its tools. */
  const reading = chatState === ChatState.LoadingConversation && messages.length > 0;
  const leftOver = isLeftOver(useThreadNotes()[sessionId]);
  const { unanswered, nudge, stop } = useNudge({
    messages,
    chatState,
    canNudge: !isSubagentSession && !acpRecovering,
    submit: appendToChat,
    stop: () => {
      void noteStopped(sessionId);
      stopStreaming();
    },
  });
  const control = useRunControl({ sessionId, chatState, messages, submit: appendToChat, stop });
  const run = control?.run;
  const agent = agentNameFromRecipe(recipe?.instructions) ?? '';
  const page = useJobPage({
    run,
    automation: session?.session_type === 'scheduled' ? session.name : undefined,
    messages,
    busy,
    agent,
  });
  useSavedResults(run, page.steps, busy);
  const paper = page.document;
  const pageOpen = !!paper;
  useEffect(() => setPaperOpen(sessionId, pageOpen), [sessionId, pageOpen]);
  useEffect(() => () => setPaperOpen(sessionId, false), [sessionId]);
  const results = useMemo(
    () => (run ? page.steps : [page.document]),
    [run, page.steps, page.document]
  );
  const activities = recipe?.activities ?? [];
  const last = useMemo(() => (busy ? null : lastAnswer(messages)), [busy, messages]);
  const retry = useCallback(() => {
    const ask = last!.ask!;
    const text = getTextAndImageContent(ask).textContent;
    void onMessageUpdate(ask.id!, text, 'edit', imageDataFromMessage(ask));
  }, [last, onMessageUpdate]);
  const empty = sessionLoaded && messages.length === 0 && !busy && !opening;

  if (sessionLoadError) {
    return (
      <div className="b-page b-lost">
        <h1 className="b-h1">{intl.formatMessage(i18n.failedToLoadSession)}</h1>
        <p className="b-lead">{whyNotOpened(sessionLoadError)}</p>
        <div className="b-act">
          <Btn look="primary" onClick={() => void retrySessionLoad()}>
            {intl.formatMessage(i18n.retry)}
          </Btn>
          {place === 'lead' ? (
            <Btn onClick={() => void setMainChat(placeId, null)}>Start a new conversation</Btn>
          ) : place === 'assistant' ? (
            <Btn onClick={() => void startOver()}>Start a new conversation</Btn>
          ) : (
            <Btn onClick={() => navigate('/')}>Back to all threads</Btn>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="b-page b-runview">
      {place === 'lead' ? (
        <LeadHead session={session} messages={messages} />
      ) : place === 'assistant' ? (
        <BuddyHead session={session} messages={messages} />
      ) : (
        <ThreadHead
          session={session}
          title={run?.name}
          agent={run ? undefined : agent}
          onSessionChange={updateSession}
        />
      )}
      {control && (
        <RunSteps
          run={control.run}
          finished={control.finished}
          busy={busy}
          ready={page.steps.map(Boolean)}
          onOpen={(step) => page.open(page.steps[step]!.messageId!)}
        />
      )}

      <section className="b-log" aria-label="Conversation" ref={workRef}>
        <ScrollArea
          ref={scrollRef}
          className="b-scroll"
          autoScroll
          onScrollChange={onScrollChange}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          data-drop-zone="true"
        >
          <div className="b-log-in">
            {empty && place === 'assistant' && <BuddyStart />}
            {empty && !run && place !== 'assistant' && (
              <WaitsForTurn sessionId={sessionId}>
                <div className="b-hello">
                  <Face agent={agent} className="b-lg" />
                  <h1 className="b-h1">What should {agent ? `the ${agent}` : 'Brandy'} do?</h1>
                </div>
              </WaitsForTurn>
            )}
            {empty && !isSubagentSession && activities.length > 0 && (
              <RecipeActivities append={appendToChat} activities={activities} />
            )}
            <SearchView key={sessionId} enabled={isActiveSession}>
              <ResultsProvider documents={results} open={page.open}>
                <TalkProvider
                  provider={sessionProvider}
                  model={sessionModel}
                  sessionId={sessionId}
                  reply={isSubagentSession ? undefined : setQuote}
                  startThread={place === 'lead' ? startThread : undefined}
                  lastAnswer={last?.id}
                  retry={last?.ask && !run && !isSubagentSession ? retry : undefined}
                >
                  <div className="b-talk">
                    <MessageList
                      messages={shownMessages}
                      agent={agent}
                      sessionId={sessionId}
                      toolCallNotifications={toolCallNotifications}
                      append={isSubagentSession ? undefined : appendToChat}
                      isUserMessage={isUserMessage}
                      isStreamingMessage={(busy || opening) && !reading}
                      newSince={newSince}
                      onRenderingComplete={handleRenderingComplete}
                      onMessageUpdate={isSubagentSession ? undefined : onMessageUpdate}
                      submitElicitationResponse={submitElicitationResponse}
                    />
                    {(busy || opening) && !reading && (
                      <LiveLine
                        sessionId={sessionId}
                        chatState={opening ? ChatState.Thinking : chatState}
                        messages={messages}
                        message={progressMessage}
                        writing={page.writing && isLong(page.document!.text)}
                        online={!!sessionProvider && !isOnThisComputer(sessionProvider)}
                      />
                    )}
                    <StandIn sessionId={sessionId} busy={busy} />
                    {!empty && !busy && !run && !isSubagentSession && (
                      <GoOn sessionId={sessionId} agent={agent} submit={appendToChat} />
                    )}
                    {unanswered && !leftOver && !run && (
                      <div className="b-unanswered" role="status">
                        <p>
                          <b>{agentLabel(agent)} stopped before it answered.</b> A smaller request
                          or a stronger model often helps.
                        </p>
                        <Btn look="ink" onClick={nudge}>
                          Ask it to go on
                        </Btn>
                      </div>
                    )}
                  </div>
                </TalkProvider>
              </ResultsProvider>
            </SearchView>
          </div>
        </ScrollArea>
        <JumpToNew scroll={scrollRef} newSince={newSince} />
        {leftAt !== null && (
          <JumpToEnd
            fresh={messages.length > leftAt}
            onGo={() => scrollRef.current?.scrollToBottom()}
          />
        )}

        {acpRecovering && (
          <p role="status" className="b-recover">
            {intl.formatMessage(i18n.reconnecting)}
          </p>
        )}

        {control && (
          <RunBar
            control={control}
            reading={!!page.current}
            onChange={() => chatInputRef.current?.focus()}
          />
        )}

        {!busy && !opening && (
          <DueReminders submit={appendToChat} chat={place === 'thread' ? sessionId : undefined} />
        )}

        <Question sessionId={sessionId} agent={agent} messages={messages} />

        {isSubagentSession ? (
          <SubagentSessionNotice
            refreshing={chatState === ChatState.LoadingConversation}
            onRefresh={() => void refreshSession()}
          />
        ) : (
          <ChatInput
            place={place}
            inputRef={chatInputRef}
            sessionId={sessionId}
            front={isActiveSession}
            handleSubmit={send}
            chatState={chatState}
            hasActiveRun={hasActiveRun}
            onStop={run?.status === 'running' ? control!.halt : stop}
            onSteerQueuedMessage={onSteerQueuedMessage}
            pauseQueueOnStop={pauseQueueOnStop}
            queueProcessingBlocked={queueProcessingBlocked || acpRecovering}
            commandHistory={commandHistory}
            initialValue={typedBefore || initialPrompt}
            placeholder={
              run
                ? 'Ask for a change'
                : shownMessages.length > 0
                  ? `Reply to ${agent.includes(', ') ? 'the team' : agent || 'Brandy'}`
                  : place === 'assistant'
                    ? 'Ask Buddy'
                    : undefined
            }
            totalTokens={tokenState?.totalTokens ?? session?.usage?.total_tokens ?? undefined}
            contextLimit={tokenState?.contextLimit}
            accumulatedCost={tokenState?.accumulatedCost ?? session?.accumulated_cost ?? undefined}
            droppedFiles={droppedFiles}
            onFilesProcessed={() => setDroppedFiles([])}
            messages={messages}
            disableAnimation={disableAnimation}
            recipe={recipe}
            initialPrompt={initialPrompt}
            sessionModel={sessionModel}
            sessionProvider={sessionProvider}
            workingDir={session?.working_dir}
            onWorkingDirChange={handleWorkingDirChange}
            liveVoice={{
              availability: liveVoiceAvailability,
              phase: ownsLiveVoice ? liveVoice.phase : 'idle',
              muted: ownsLiveVoice ? liveVoice.muted : false,
              activeInAnotherSession: liveVoiceActiveInAnotherSession,
              start: () => startLiveVoice(),
              stop: liveVoice.stop,
              toggleMute: liveVoice.toggleMute,
            }}
            quote={quote}
            onQuoteDone={dropQuote}
          />
        )}
      </section>

      {paper &&
        isActiveSession &&
        stageRoom &&
        createPortal(
          <Paper document={paper} writing={page.writing} onClose={page.close} />,
          stageRoom
        )}

      {!isSubagentSession && <QuoteButton within={workRef} onQuote={setQuote} />}
    </div>
  );
}
