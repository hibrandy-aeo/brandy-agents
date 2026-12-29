import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Message } from '../../../types/message';
import type { Session } from '../../../types/session';
import { conversationText } from '../job/documents';
import { ReportSheet } from '../job/ReportSheet';
import { TechnicalDetails } from '../job/TechnicalDetails';
import { saveConversation } from '../jobs';
import { MoreMenu, type MenuItem } from '../menu';
import { IconBtn } from '../ui';
import { ProjectSheet } from '../projects/ProjectSheet';
import { NO_BRAND, noteThread, openPlace, setMainChat } from '../workflows/store';
import { useHere } from './here';
import { showPanel } from './panel';

/** Above the main chat. There is one per brand and per project, so it carries that name. */
export function LeadHead({ session, messages = [] }: { session?: Session; messages?: Message[] }) {
  const navigate = useNavigate();
  const { brand, project, place, placeId } = useHere();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<'details' | 'report' | null>(null);
  const name = place?.name ?? 'My work';
  const folder = session?.working_dir ?? place?.dir;

  const startOver = async () => {
    await noteThread(session!.id, { brand: placeId, resolved: true });
    await setMainChat(placeId, null);
  };

  const items: MenuItem[] = [];
  if (folder) {
    items.push({
      icon: 'folder',
      label: 'Open its folder',
      onSelect: () => void window.electron.openDirectoryInExplorer(folder),
    });
  }
  if (session) {
    items.push(
      { icon: 'edit', label: 'Start a new conversation', onSelect: () => void startOver() },
      {
        icon: 'download',
        label: 'Save the conversation',
        onSelect: () => void saveConversation(name, conversationText(name, messages)),
      },
      { icon: 'settings', label: 'Technical details', onSelect: () => setOpen('details') },
      { icon: 'download', label: 'Save a report of a problem', onSelect: () => setOpen('report') }
    );
  }

  return (
    <header className="b-job-h">
      {project && (
        <button
          type="button"
          className="b-crumb"
          title={brand?.name ?? 'My work'}
          onClick={() => void openPlace(brand?.id ?? NO_BRAND)}
        >
          <span>{brand?.name ?? 'My work'}</span>
          <i aria-hidden="true">/</i>
        </button>
      )}
      <h1 title={name}>{name}</h1>
      {items.length > 0 && <MoreMenu label={`More for ${name}`} items={items} align="start" />}
      <span className="b-grow" />
      <IconBtn
        icon="settings"
        label={place ? `What your agents know about ${name}` : 'Add your brand'}
        onClick={() => (project ? setEditing(true) : navigate('/brand'))}
      />
      <IconBtn icon="side" label="Show the panel" className="b-show-panel" onClick={showPanel} />
      {editing && (
        <ProjectSheet
          project={project}
          onDone={() => setEditing(false)}
          onClose={() => setEditing(false)}
        />
      )}
      {open === 'details' && (
        <TechnicalDetails sessionId={session!.id} onClose={() => setOpen(null)} />
      )}
      {open === 'report' && <ReportSheet sessionId={session!.id} onClose={() => setOpen(null)} />}
    </header>
  );
}
