import { useState } from 'react';
import { MoreMenu, type MenuItem } from '../menu';
import { IconBtn } from '../ui';
import { ScreenshotSheet } from './ScreenshotSheet';

/** Everything that can go along with a message, and what this chat may use. */
export function AddMenu({
  onFiles,
  onFolder,
  onPicture,
  more,
}: {
  onFiles: () => void;
  onFolder: (path: string) => void;
  onPicture: (dataUrl: string) => void;
  more: MenuItem[];
}) {
  const [picking, setPicking] = useState(false);

  const chooseFolder = async () => {
    const path = await window.electron.brandy.chooseFolder('Choose a folder to add');
    if (path) onFolder(path);
  };

  return (
    <>
      <MoreMenu
        label="Add"
        align="start"
        side="top"
        button={<IconBtn icon="plus" label="Add" title="Files, folders, screenshots and tools" />}
        items={[
          { icon: 'file', label: 'Files or pictures', onSelect: onFiles },
          { icon: 'folder', label: 'A folder', onSelect: () => void chooseFolder() },
          { icon: 'screen', label: 'Take a screenshot', onSelect: () => setPicking(true) },
          ...more,
        ]}
      />
      {picking && <ScreenshotSheet onTaken={onPicture} onClose={() => setPicking(false)} />}
    </>
  );
}
