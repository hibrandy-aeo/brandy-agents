import { useState, type ReactNode } from 'react';
import type { Project } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import type { MenuItem } from '../menu';
import { Confirm } from '../ui';
import { moveAutomations } from '../workflows/automations';
import { removeProject, saveProject } from '../workflows/store';
import { ProjectSheet } from './ProjectSheet';

/** What can be done with a project, and the windows for it. */
export function useProjectMenu(project: Project): { items: MenuItem[]; sheets: ReactNode } {
  const [open, setOpen] = useState<'edit' | 'remove' | null>(null);
  const close = () => setOpen(null);

  const remove = async () => {
    close();
    try {
      const brand = await removeProject(project.id);
      await moveAutomations(project.id, brand);
    } catch (e) {
      toastError({ title: 'The project is still there', msg: errorMessage(e, 'Try again.') });
    }
  };

  return {
    items: [
      { icon: 'settings', label: 'Project settings', onSelect: () => setOpen('edit') },
      {
        icon: 'pin',
        label: project.pinned ? 'Unpin from the sidebar' : 'Pin to the sidebar',
        onSelect: () => void saveProject({ ...project, pinned: !project.pinned }),
      },
      {
        icon: 'folder',
        label: 'Open its folder',
        onSelect: () => void window.electron.openDirectoryInExplorer(project.dir),
      },
      { icon: 'x', label: 'Remove project', onSelect: () => setOpen('remove'), apart: true },
    ],
    sheets: (
      <>
        {open === 'edit' && <ProjectSheet project={project} onDone={close} onClose={close} />}
        {open === 'remove' && (
          <Confirm
            title={`Remove ${project.name}?`}
            text="Its chats move to the threads of the brand. The folder and its files stay where they are."
            action="Remove project"
            onClose={close}
            onConfirm={() => void remove()}
          />
        )}
      </>
    ),
  };
}
