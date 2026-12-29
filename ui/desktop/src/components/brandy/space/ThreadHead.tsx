import { useState } from 'react';
import { useNavigate } from 'react-router';
import { getSessionDisplayName } from '../../../sessions';
import type { Message } from '../../../types/message';
import type { Session } from '../../../types/session';
import { showAgentsTab, useBrowser } from '../browser/browser';
import { conversationText } from '../job/documents';
import { ReportSheet } from '../job/ReportSheet';
import { TechnicalDetails } from '../job/TechnicalDetails';
import { copyJob, deleteJob, DeleteJob, RenameJob, saveConversation } from '../jobs';
import { MoreMenu } from '../menu';
import { Face, IconBtn } from '../ui';
import { noteThread, useThreadNotes } from '../workflows/store';
import { threadPath } from './chat';
import { STATES, StateMark } from '../threads/StateMark';
import { useWork } from '../threads/useWork';
import { onlyFileNames } from '../threads/fileNames';
import { WidenButton } from './PanelButtons';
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
  messages = [],
  onSessionChange,
}: {
  /** Missing while the thread has no first message yet. */
  session?: Session;
  /** Shown instead of the session's own name. */
  title?: string;
  /** Whose thread it is, when one agent has it. */
  agent?: string;
  messages?: Message[];
  onSessionChange?: (update: (session: Session) => Session) => void;
}) {
  const navigate = useNavigate();
  const notes = useThreadNotes();
  const stage = useStage();
  const beside = !!session && stage?.thread === session.id;
  const [open, setOpen] = useState<'rename' | 'details' | 'report' | 'delete' | null>(null);
  const close = () => setOpen(null);
  const title = !session
    ? 'New thread'
    : session.user_set_name
      ? session.name
      : onlyFileNames(notes[session.id]?.title || givenTitle || getSessionDisplayName(session));
  const resolved = !!session && !!notes[session.id]?.resolved;
  const back = () => navigate('/');

  const copy = async () => {
    const id = await copyJob(session!.id);
    if (id) navigate(threadPath(id));
  };

  const resolve = async () => {
    await noteThread(session!.id, { resolved: !resolved });
    if (!resolved) back();
  };

  return (
    <header className="b-job-h b-thread-h">
      <IconBtn icon="back" label="Back to all threads" onClick={back} />
      {session && agent !== undefined && <Face agent={agent} className="b-xs" />}
      <h1 title={title}>{title}</h1>
      {session && <WorkState id={session.id} />}
      {session && (
        <MoreMenu
          label="More for this thread"
          items={[
            { icon: 'edit', label: 'Rename', onSelect: () => setOpen('rename') },
            {
              icon: resolved ? 'refresh' : 'check',
              label: resolved ? 'Reopen' : 'Resolve',
              onSelect: () => void resolve(),
            },
            { icon: 'copy', label: 'Make a copy', onSelect: () => void copy() },
            {
              icon: 'book',
              label: 'Make it a skill',
              onSelect: () => navigate('/skills/edit', { state: { job: session.id } }),
            },
            {
              icon: 'folder',
              label: 'Open its folder',
              onSelect: () => void window.electron.openDirectoryInExplorer(session.working_dir),
            },
            {
              icon: 'download',
              label: 'Save the conversation',
              onSelect: () => void saveConversation(title, conversationText(title, messages)),
            },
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
            { icon: 'bin', label: 'Delete', onSelect: () => setOpen('delete') },
          ]}
        />
      )}
      <span className="b-grow" />
      {session && <ItsWebsite id={session.id} />}
      <WidenButton />
      {session && (
        <IconBtn
          icon="side"
          label={beside ? 'Close what is beside it' : 'Open something beside it'}
          aria-pressed={beside}
          onClick={() => (beside ? closeStage() : openShelf(session.id))}
        />
      )}
      {open === 'rename' && (
        <RenameJob
          id={session!.id}
          name={title}
          onClose={close}
          onRenamed={(name) =>
            onSessionChange?.((current) => ({ ...current, name, user_set_name: true }))
          }
        />
      )}
      {open === 'report' && <ReportSheet sessionId={session!.id} onClose={close} />}
      {open === 'details' && <TechnicalDetails sessionId={session!.id} onClose={close} />}
      {open === 'delete' && (
        <DeleteJob
          name={title}
          onClose={close}
          onConfirm={async () => {
            close();
            if (await deleteJob(session!.id)) back();
          }}
        />
      )}
    </header>
  );
}
