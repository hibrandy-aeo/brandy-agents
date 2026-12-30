import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useChatContext } from '../../../contexts/ChatContext';
import type { LiveVoiceController } from '../../../liveVoice/useLiveVoice';
import type { UserInput } from '../../../types/message';
import { cn } from '../../../utils';
import ChatSessionsContainer, { type ActiveSession } from '../../ChatSessionsContainer';
import { setShownChats } from '../threads/status';
import { openPlace } from '../workflows/store';
import { Composer } from './Composer';
import { useIsGeneral } from './general';
import { useHere } from './here';
import { CHAT_MIN, PANEL_MIN, setNarrow, setPanel, usePanel } from './panel';
import { PanelTabs } from './PanelTabs';
import { Shelf } from './Shelf';
import { Stage } from './StageView';
import { StageRoom, usePapers, useStage } from './stage';

const STEP = 24;

function useRoom() {
  const room = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    // Behind another page it has no width, and would come back in the wrong layout.
    const measure = () => setWidth((before) => room.current?.clientWidth || before);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(room.current!);
    return () => observer.disconnect();
  }, []);

  return { room, width };
}

/** The main chat, the panel with its threads, and what is open in large between them. */
export function Workspace({
  shown,
  activeSessions,
  mainDraft,
  threadDraft,
  liveVoice,
}: {
  /** False while the user is on another page. The chats go on working. */
  shown: boolean;
  activeSessions: ActiveSession[];
  mainDraft: RefObject<string>;
  threadDraft: RefObject<string>;
  liveVoice: LiveVoiceController;
}) {
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const [params] = useSearchParams();
  const { setChat } = useChatContext()!;
  const { placeId, chats, mainId, ready } = useHere();
  const panel = usePanel();
  const stage = useStage();
  const papers = usePapers();
  const { room, width } = useRoom();
  const [stageRoom, setStageRoom] = useState<HTMLElement | null>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);

  const inThread = pathname === '/pair';
  const threadId = inThread ? params.get('resumeSessionId') : null;
  const front = inThread ? threadId : (mainId ?? null);
  const narrow = width > 0 && width < PANEL_MIN + CHAT_MIN;

  const exhibit = stage && stage.thread === threadId && (!inThread || threadId) ? stage : null;
  const staged = !!exhibit || (!!front && papers.has(front));
  const panelOpen = inThread || (narrow ? panel.peek : panel.open);
  const showPanel = panelOpen && !(staged && (narrow || !inThread));
  const fromElsewhere =
    inThread && !threadId
      ? (state as { initialMessage?: UserInput } | null)?.initialMessage
      : undefined;
  const [opening, setOpening] = useState(!!fromElsewhere);
  /** A new chat has the whole room until its first message. */
  const fresh = inThread && !threadId && !opening;
  const alone = useIsGeneral(threadId);
  const showMain =
    !fresh && !alone && (staged ? !narrow && !inThread : !(panelOpen && (narrow || panel.wide)));

  useLayoutEffect(() => setNarrow(narrow), [narrow]);

  // A link to the main chat, for example from a notification, leads to its own place.
  useEffect(() => {
    const owner = threadId && Object.keys(chats).find((place) => chats[place] === threadId);
    if (!owner) return;
    if (owner !== placeId) void openPlace(owner);
    void navigate('/', { replace: true });
  }, [threadId, chats, placeId, navigate]);

  const { mains, threads } = useMemo(() => {
    const leads = new Set(Object.values(chats));
    const all = new Map(activeSessions.map((session) => [session.sessionId, session]));
    [mainId, threadId].forEach((id) => {
      if (id && !all.has(id)) all.set(id, { sessionId: id });
    });
    // In a fixed order, because moving a chat in the page makes it forget how far it was scrolled.
    const sorted = [...all.values()].sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    return {
      mains: sorted.filter(({ sessionId }) => leads.has(sessionId)),
      threads: sorted.filter(({ sessionId }) => !leads.has(sessionId)),
    };
  }, [activeSessions, chats, mainId, threadId]);

  useEffect(() => {
    const seen = [showMain && mainId, showPanel && threadId];
    setShownChats(shown ? seen.filter((id): id is string => !!id) : []);
  }, [shown, showMain, showPanel, mainId, threadId]);

  const side = Math.max(PANEL_MIN, Math.min(panel.width, width - CHAT_MIN));
  const resize = (next: number) =>
    setPanel({ width: Math.max(PANEL_MIN, Math.min(next, width - CHAT_MIN)) });
  const beside = [staged, showMain, showPanel].filter(Boolean).length > 1;

  return (
    <StageRoom value={stageRoom}>
      <div
        ref={room}
        className={cn('b-space', staged && 'b-staged', beside && 'b-beside', narrow && 'b-tight')}
        style={{ '--b-side-w': `${side}px` } as React.CSSProperties}
      >
        <div className="b-stage" hidden={!staged}>
          <div ref={setStageRoom} className="b-stage-room" hidden={!!exhibit} />
          {exhibit &&
            (exhibit.exhibits.length > 0 ? (
              <Stage stage={exhibit} />
            ) : (
              <Shelf thread={exhibit.thread!} covers={narrow} />
            ))}
        </div>

        <section className="b-mainchat" aria-label="Main chat" hidden={!showMain}>
          <ChatSessionsContainer
            place="lead"
            sessions={mains}
            shown={mainId ?? null}
            front={shown && !inThread}
            setChat={setChat}
            liveVoice={liveVoice}
          />
          {ready && !mainId && <Composer place="lead" draftRef={mainDraft} liveVoice={liveVoice} />}
        </section>

        {beside && (
          <div
            className="b-space-grip"
            role="separator"
            aria-orientation="vertical"
            aria-label="Width of the panel"
            aria-valuenow={Math.round(side)}
            aria-valuemin={PANEL_MIN}
            aria-valuemax={Math.round(width - CHAT_MIN)}
            tabIndex={0}
            onPointerDown={(event) => {
              drag.current = { x: event.clientX, width: side };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!drag.current) return;
              const moved = event.clientX - drag.current.x;
              resize(drag.current.width + (staged ? moved : -moved));
            }}
            onPointerUp={() => (drag.current = null)}
            onKeyDown={(event) => {
              const step = staged ? STEP : -STEP;
              if (event.key === 'ArrowLeft') resize(side - step);
              if (event.key === 'ArrowRight') resize(side + step);
            }}
          />
        )}

        <aside className="b-panel" aria-label={inThread ? 'Thread' : 'Panel'} hidden={!showPanel}>
          <ChatSessionsContainer
            place="thread"
            sessions={threads}
            shown={threadId}
            front={shown && inThread}
            setChat={setChat}
            liveVoice={liveVoice}
          />
          {ready && inThread && !threadId && (
            <Composer
              place="thread"
              draftRef={threadDraft}
              liveVoice={liveVoice}
              opening={fromElsewhere}
              onOpening={setOpening}
            />
          )}
          {/* Stays behind an open thread, so that the list is where it was on the way back. */}
          {ready && (panel.open || panel.peek) && (
            <div className="b-chat" hidden={inThread}>
              <PanelTabs />
            </div>
          )}
        </aside>
      </div>
    </StageRoom>
  );
}
