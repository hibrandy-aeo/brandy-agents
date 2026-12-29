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
import { AgentChip } from '../composer';
import { AgentModel } from '../models/AgentModel';
import { useAgents } from '../useAgents';
import { useAgentModels } from '../workflows/store';
import { createMainChat, createThread, threadPath, useStart } from './chat';
import { useHere } from './here';
import { LeadHead } from './LeadHead';
import type { ChatPlace } from './place';
import { NewChat, Welcome } from './Welcome';
import { WherePick } from './WherePick';

/** What another page asks for when it sends the user here with something to do. */
interface ThreadRequest {
  workingDir?: string;
  agent?: string;
  draft?: string;
  quote?: string;
}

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
  opening = false,
}: {
  place: ChatPlace;
  /** Unsent text, kept above this screen because it goes away with every other page. */
  draftRef: RefObject<string>;
  liveVoice: LiveVoiceController;
  /** A message from another window is on its way into a thread of its own. */
  opening?: boolean;
}) {
  const navigate = useNavigate();
  const { state, key } = useLocation();
  const request = (place === 'thread' ? state : null) as ThreadRequest | null;
  const { placeId, project } = useHere();
  const { extensionsList } = useConfig();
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
  const [tools, setTools] = useState<NextChatExtensionDraft | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = starting || opening;

  // Every brand has a folder of its own, and a computer elsewhere may bring another one.
  useEffect(() => {
    let current = true;
    pickedDir.current = null;
    setOwnDir(null);
    void getEffectiveWorkingDir(request?.workingDir).then((dir) => {
      if (current && !pickedDir.current) setWorkingDir(dir);
    });
    return () => {
      current = false;
    };
  }, [request?.workingDir, placeId]);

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
    if (request?.agent) setAgentName(request.agent);
    if (request?.draft) applyStarter(request.draft);
    if (request?.quote) setQuote(request.quote);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const toolsForMenu = useMemo(
    () => tools ?? createNextChatExtensionDraft(extensionsList),
    [extensionsList, tools]
  );

  const create = async (message?: UserInput) => {
    // The folder of another computer may still be on its way when the user sends.
    const dir = pickedDir.current ?? (await getEffectiveWorkingDir(request?.workingDir));
    if (place === 'lead') {
      return createMainChat({
        brand: placeId,
        project: project?.name,
        workingDir: dir,
        agents,
        message,
      });
    }
    return createThread({
      brand: placeId,
      workingDir: dir,
      agent,
      extensions: extensionsList,
      onlyTools: tools ? selectNextChatExtensions(extensionsList, tools) : undefined,
      message,
    });
  };

  const submit = async (message: UserInput) => {
    if (message.images.length === 0 && !message.msg.trim()) return;
    const sent = draftRef.current;
    const id = await start(() => create(message));
    if (!id) return;
    if (draftRef.current === sent) draftRef.current = '';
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
      chatState={busy ? ChatState.LoadingConversation : ChatState.Idle}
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
      where={place === 'thread' && <WherePick folder={ownDir} onFolder={pickDir} />}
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
        availability: busy ? null : availability,
        phase: 'idle',
        muted: false,
        activeInAnotherSession: liveVoice.activeSessionId !== null,
        start: startVoice,
        stop: liveVoice.stop,
        toggleMute: liveVoice.toggleMute,
      }}
    />
  );
  const wait = busy && (
    <p className="b-live b-starting" role="status">
      {place === 'lead' ? 'Opening the chat' : 'Opening the thread'}
      <i className="b-run-dots" aria-hidden="true" />
    </p>
  );

  if (place === 'thread') {
    return (
      <div
        className="b-page b-newchat-room"
        data-drop-zone="true"
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <NewChat agent={agent} onPick={applyStarter}>
          {wait}
          {box}
        </NewChat>
      </div>
    );
  }
  return (
    <div className="b-page b-runview">
      <LeadHead />
      <div className="b-log" data-drop-zone="true" onDrop={handleDrop} onDragOver={handleDragOver}>
        <div className="b-scroll b-greet-room">
          <Welcome onPick={applyStarter} />
        </div>
        {wait}
        {box}
      </div>
    </div>
  );
}
