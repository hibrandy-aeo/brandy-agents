import { useState } from 'react';
import { useNavigate } from 'react-router';
import { getSessionDisplayName } from '../../../sessions';
import type { Session } from '../../../types/session';
import { showAgentsTab, useBrowser } from '../browser/browser';
import { ReportSheet } from '../job/ReportSheet';
import { TechnicalDetails } from '../job/TechnicalDetails';
import { MoreMenu } from '../menu';
import { Face, IconBtn } from '../ui';
import { useEveryThread } from '../threads/useThreads';
import { useThreadNotes } from '../workflows/store';
import { threadPath } from './chat';
import { useIsGeneral } from './general';
import { useHere } from './here';
import { STATES, StateMark } from '../threads/StateMark';
import { useWork } from '../threads/useWork';
import { onlyFileNames } from '../threads/fileNames';
import { WidenButton } from './PanelButtons';
import { useThreadMenu } from './threadMenu';
import { closeStage, openShelf, useStage } from './stage';

function WorkState({ id }: { id: string }) {
  const { state } = useWork(id);
  if (!state) return null;
  return (
    <span className="b-thread-state">
      <StateMark state={state} />
      <span>{STATES[state]}</span>
    </span>
  );
}

/** The website that this thread works on, in the Browser tab. */
function ItsWebsite({ id }: { id: string }) {
  const navigate = useNavigate();
  const tab = useBrowser().tabs.findLast(({ session }) => session === id);
  if (!tab) return null;
  return (
    <IconBtn
      icon="globe"
      label={`See its website: ${tab.title || tab.url}`}
      onClick={() => {
        navigate('/');
        void showAgentsTab(tab.id);
      }}
    />
  );
}

/** Above a thread: the way back to the list, its name, and what can be done with it. */
export function ThreadHead({
  session,
  title: givenTitle,
  agent,
  alone,
  onSessionChange,
}: {
  /** Missing while the thread has no first message yet. */
  session?: Session;
  /** Shown instead of the session's own name. */
  title?: string;
  /** Whose thread it is, when one agent has it. */
  agent?: string;
  /** A general chat, which has no list or main chat to go back to. */
  alone?: boolean;
  onSessionChange?: (update: (session: Session) => Session) => void;
}) {
  const navigate = useNavigate();
  const notes = useThreadNotes();
  const stage = useStage();
  const beside = !!session && stage?.thread === session.id;
  const isGeneral = useIsGeneral(session?.id);
  const standsAlone = alone || isGeneral;
  const known = useEveryThread().threads.find(({ id }) => id === session?.id);
  const { placeId } = useHere();
  const [open, setOpen] = useState<'details' | 'report' | null>(null);
  const close = () => setOpen(null);
  const title = !session
    ? givenTitle || 'New thread'
    : session.user_set_name
      ? session.name
      : onlyFileNames(notes[session.id]?.title || givenTitle || getSessionDisplayName(session));
  const back = () =>
    standsAlone ? navigate('/pair', { state: { general: true } }) : navigate('/');

  const { items, dialogs } = useThreadMenu(
    {
      id: session?.id ?? '',
      title,
      placeId: known?.placeId ?? placeId,
      unread: known?.unread,
      result: known?.result,
      session: session && { id: session.id, name: title, workingDir: session.working_dir },
    },
    {
      onOpen: (id) => navigate(threadPath(id)),
      onRenamed: (name) =>
        onSessionChange?.((current) => ({ ...current, name, user_set_name: true })),
      onGone: back,
    },
    session && [
      {
        icon: 'book',
        label: 'Make it a skill',
        apart: true,
        onSelect: () => navigate('/skills/edit', { state: { job: session.id } }),
      },
      {
        icon: 'folder',
        label: 'Open its folder',
        onSelect: () => void window.electron.openDirectoryInExplorer(session.working_dir),
      },
      {
        icon: 'info',
        label: 'Problem or question',
        items: [
          {
            icon: 'settings',
            label: 'Technical details',
            onSelect: () => setOpen('details'),
          },
          {
            icon: 'download',
            label: 'Save a report of a problem',
            onSelect: () => setOpen('report'),
          },
        ],
      },
    ]
  );

  return (
    <header className="b-job-h b-thread-h">
      {!standsAlone && <IconBtn icon="back" label="Back to all threads" onClick={back} />}
      {agent !== undefined && <Face agent={agent} className="b-xs" />}
      <h1 title={title}>{title}</h1>
      {session && <WorkState id={session.id} />}
      {session && <MoreMenu label="More for this thread" items={items} />}
      <span className="b-grow" />
      {session && <ItsWebsite id={session.id} />}
      {!standsAlone && <WidenButton />}
      {session && (
        <IconBtn
          icon="side"
          label={beside ? 'Close what is beside it' : 'Open something beside it'}
          aria-pressed={beside}
          onClick={() => (beside ? closeStage() : openShelf(session.id))}
        />
      )}
      {open === 'report' && <ReportSheet sessionId={session!.id} onClose={close} />}
      {open === 'details' && <TechnicalDetails sessionId={session!.id} onClose={close} />}
      {session && dialogs}
    </header>
  );
}
