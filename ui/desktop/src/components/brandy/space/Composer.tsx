import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { LiveVoiceAvailabilityResponse_unstable } from '@aaif/goose-acp-client';
import { subscribeToAcpRecovery } from '../../../acp/acpConnection';
import { acpGetLiveVoiceAvailability } from '../../../acp/liveVoice';
import { useFileDrop } from '../../../hooks/useFileDrop';
import type { LiveVoiceController } from '../../../liveVoice/useLiveVoice';
import { ChatState } from '../../../types/chatState';
import type { UserInput } from '../../../types/message';
import {
  createNextChatExtensionDraft,
  selectNextChatExtensions,
  type NextChatExtensionDraft,
} from '../../../utils/nextChatExtensions';
import { getEffectiveWorkingDir, getInitialWorkingDir } from '../../../utils/workingDir';
import ChatInput from '../../ChatInput';
import { useConfig } from '../../ConfigContext';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { AgentChip } from '../composer';
import { AgentModel } from '../models/AgentModel';
import { DueReminders } from '../reminders/DueReminders';
import { useAgents } from '../useAgents';
import { NO_BRAND, useAgentModels } from '../workflows/store';
import { sendMail } from '../threads/mail';
import { createMainChat, createThread, prepareThread, threadPath, useStart } from './chat';
import { useHere } from './here';
import { LeadHead } from './LeadHead';
import { handOver } from './opening';
import { OpeningChat } from './OpeningChat';
import type { ChatPlace } from './place';
import { dropSpareSoon } from './spare';
import { NewChat, Welcome } from './Welcome';
import { WherePick } from './WherePick';

const PREPARE_AFTER_MS = 400;

/** What another page asks for when it sends the user here with something to do. */
interface ThreadRequest {
  workingDir?: string;
  /** For a chat that belongs to no brand. */
  general?: boolean;
  agent?: string;
  draft?: string;
  quote?: string;
}

const folderFor = (general: boolean, wanted?: string) =>
  general && !wanted ? window.electron.brandy.generalFolder() : getEffectiveWorkingDir(wanted);

function useVoiceAvailability() {
  const [availability, setAvailability] = useState<LiveVoiceAvailabilityResponse_unstable | null>(
    null
  );

  useEffect(() => {
    let turn = 0;
    const ask = async () => {
      const mine = ++turn;
      const answer = await acpGetLiveVoiceAvailability().catch(() => null);
      if (mine === turn) setAvailability(answer);
    };
    void ask();
    const stop = subscribeToAcpRecovery((recovering) => {
      if (!recovering) void ask();
    });
    return () => {
      turn++;
      stop();
    };
  }, []);

  return availability;
}

/** A chat before its first message: the main one of a brand, or a new thread. */
export function Composer({
  place,
  draftRef,
  liveVoice,
  opening,
  onOpening,
}: {
  place: ChatPlace;
  /** Unsent text, kept above this screen because it goes away with every other page. */
  draftRef: RefObject<string>;
  liveVoice: LiveVoiceController;
  /** A message from another window, on its way into a thread of its own. */
  opening?: UserInput;
  /** Its first message is on its way into a thread beside the main chat. */
  onOpening?: (opening: boolean) => void;
}) {
  const navigate = useNavigate();
  const { state, key } = useLocation();
  const request = (place === 'thread' ? state : null) as ThreadRequest | null;
  const { brand, placeId, project } = useHere();
  const { extensionsList } = useConfig();
  const { currentModel, currentProvider } = useModelAndProvider();
  const { agents } = useAgents();
  const { starting, start } = useStart();
  const availability = useVoiceAvailability();
  const { droppedFiles, setDroppedFiles, handleDrop, handleDragOver } = useFileDrop();
  const [agentName, setAgentName] = useState(request?.agent ?? null);
  const agentModels = useAgentModels();
  const agent = agents.find(({ name }) => name === agentName) ?? null;
  const [starter, setStarter] = useState(request?.draft ?? '');
  const [quote, setQuote] = useState(request?.quote ?? null);
  const [workingDir, setWorkingDir] = useState(request?.workingDir ?? getInitialWorkingDir());
  const pickedDir = useRef<string | null>(null);
  /** A folder the user picked in place of that of the brand. */
  const [ownDir, setOwnDir] = useState<string | null>(null);
  const [isGeneral, setGeneral] = useState(!!request?.general);
  const general = isGeneral && place === 'thread' && !!brand;
  const [tools, setTools] = useState<NextChatExtensionDraft | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [sent, setSent] = useState<UserInput | null>(null);
  const shownMessage = sent ?? opening;
  /** What the user writes after the first message, while its chat is still being made. */
  const typed = useRef('');
  const next = useRef<UserInput[]>([]);

  // Every brand has a folder of its own, and a computer elsewhere may bring another one.
  useEffect(() => {
    let current = true;
    pickedDir.current = null;
    setOwnDir(null);
    void folderFor(general, request?.workingDir).then((dir) => {
      if (current && !pickedDir.current) setWorkingDir(dir);
    });
    return () => {
      current = false;
    };
  }, [request?.workingDir, placeId, general]);

  const applyStarter = useCallback(
    (prompt: string) => {
      draftRef.current = prompt;
      // The draft wins over the first value, which only has to change for the box to reload.
      setStarter((before) => (before === prompt ? `${prompt} ` : prompt));
      requestAnimationFrame(() => {
        input.current?.focus();
        input.current?.setSelectionRange(prompt.length, prompt.length);
      });
    },
    [draftRef]
  );

  // Other pages send an agent or a text here while this screen may already be open.
  useEffect(() => {
    if (request) setGeneral(!!request.general);
    if (request?.agent) setAgentName(request.agent);
    if (request?.draft) applyStarter(request.draft);
    if (request?.quote) setQuote(request.quote);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const toolsForMenu = useMemo(
    () => tools ?? createNextChatExtensionDraft(extensionsList),
    [extensionsList, tools]
  );

  // Tools that are online take seconds to start, so they start while the user still writes.
  const prepares = place === 'thread' && !agentName && !shownMessage && extensionsList.length > 0;
  useEffect(() => {
    if (!prepares) return;
    const timer = window.setTimeout(() => {
      prepareThread(workingDir, {
        extensions: extensionsList,
        onlyTools: tools ? selectNextChatExtensions(extensionsList, tools) : undefined,
      }).catch(() => {});
    }, PREPARE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [prepares, workingDir, extensionsList, tools, currentModel, currentProvider]);
  useEffect(() => (place === 'thread' ? dropSpareSoon : undefined), [place]);

  useEffect(() => {
    onOpening?.(!!shownMessage && !general);
    return () => onOpening?.(false);
  }, [onOpening, shownMessage, general]);

  const create = async (message?: UserInput) => {
    const onMade = (id: string) => {
      if (message) handOver(id, { message, typed: typed.current });
    };
    // The folder of another computer may still be on its way when the user sends.
    const dir = pickedDir.current ?? (await folderFor(general, request?.workingDir));
    if (place === 'lead') {
      return createMainChat({
        brand: placeId,
        project: project?.name,
        workingDir: dir,
        agents,
        message,
        onMade,
      });
    }
    return createThread({
      brand: general ? NO_BRAND : placeId,
      workingDir: dir,
      agent,
      extensions: extensionsList,
      onlyTools: tools ? selectNextChatExtensions(extensionsList, tools) : undefined,
      message,
      onMade,
    });
  };

  const submit = async (message: UserInput) => {
    if (message.images.length === 0 && !message.msg.trim()) return;
    typed.current = '';
    next.current = [];
    setSent(message);
    const id = await start(() => create(message));
    if (!id) {
      setSent(null);
      return;
    }
    draftRef.current = '';
    next.current.forEach((later) => sendMail(id, later));
    if (place === 'thread') navigate(threadPath(id), { replace: true });
  };

  const startVoice = async () => {
    if (liveVoice.activeSessionId) {
      navigate(threadPath(liveVoice.activeSessionId));
      return;
    }
    const id = await start(() => create());
    if (id) {
      navigate(place === 'lead' ? '/' : threadPath(id), {
        replace: true,
        state: { startLiveVoice: true },
      });
    }
  };

  const pickDir = (dir: string | null) => {
    pickedDir.current = dir;
    setOwnDir(dir);
    if (dir) setWorkingDir(dir);
  };

  const box = (
    <ChatInput
      place={place}
      sessionId={null}
      draftRef={draftRef}
      handleSubmit={(message) => void submit(message)}
      chatState={starting ? ChatState.LoadingConversation : ChatState.Idle}
      hasActiveRun={false}
      initialValue={starter}
      quote={quote}
      onQuoteDone={() => setQuote(null)}
      totalTokens={0}
      droppedFiles={droppedFiles}
      onFilesProcessed={() => setDroppedFiles([])}
      messages={[]}
      disableAnimation
      workingDir={workingDir}
      onWorkingDirChange={pickDir}
      inputRef={input}
      nextChatExtensionDraft={place === 'thread' ? toolsForMenu : undefined}
      onNextChatExtensionDraftChange={setTools}
      placeholder={
        place === 'lead'
          ? 'Ask Brandy a question or start a task'
          : 'Describe the job in your own words'
      }
      modelOfAgent={agent && agentModels[agent.name] && <AgentModel agent={agent.name} />}
      where={
        place === 'thread' && (
          <WherePick folder={ownDir} onFolder={pickDir} general={general} onGeneral={setGeneral} />
        )
      }
      leading={
        place === 'thread' && (
          <AgentChip
            agents={agents}
            selected={agent}
            onSelect={(next) => setAgentName(next?.name ?? null)}
          />
        )
      }
      liveVoice={{
        availability: starting ? null : availability,
        phase: 'idle',
        muted: false,
        activeInAnotherSession: liveVoice.activeSessionId !== null,
        start: startVoice,
        stop: liveVoice.stop,
        toggleMute: liveVoice.toggleMute,
      }}
    />
  );
  // The box stays there behind the chat, with all that was added to it, in case it does not start.
  const room =
    place === 'thread' ? (
      <div
        className="b-page b-newchat-room"
        hidden={!!shownMessage}
        data-drop-zone="true"
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <NewChat agent={agent} general={general} onPick={applyStarter}>
          {box}
        </NewChat>
      </div>
    ) : (
      <div className="b-page b-runview" hidden={!!shownMessage}>
        <LeadHead />
        <div
          className="b-log"
          data-drop-zone="true"
          onDrop={handleDrop}
          onDragOver={handleDragOver}
        >
          <div className="b-scroll b-greet-room">
            <Welcome onPick={applyStarter} />
          </div>
          <DueReminders submit={(msg) => void submit({ msg, images: [] })} />
          {box}
        </div>
      </div>
    );

  return (
    <>
      {shownMessage && (
        <OpeningChat
          place={place}
          message={shownMessage}
          general={general}
          agent={agent}
          workingDir={workingDir}
          typed={typed}
          onSend={(later) => next.current.push(later)}
        />
      )}
      {room}
    </>
  );
}
