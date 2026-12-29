import { useEffect, useState } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Icon, Sheet } from '../ui';
import { folderName } from './text';

export function FolderSheet({
  folder,
  onPick,
  onClose,
}: {
  folder: string;
  onPick: (folder: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    void window.electron.listRecentDirs().then(setRecent);
  }, []);
  const others = recent.filter((dir) => dir && dir !== folder).slice(0, 6);

  const pick = async (dir: string) => {
    try {
      await onPick(dir);
      await window.electron.addRecentDir(dir);
      onClose();
    } catch (error) {
      toastError({
        title: 'Could not use that folder',
        msg: errorMessage(error, 'Choose another one.'),
      });
    }
  };
  const choose = async () => {
    const picked = await window.electron.brandy.chooseFolder('Folder for this chat', folder);
    if (picked) await pick(picked);
  };

  return (
    <Sheet label="Folder for this chat" onClose={onClose}>
      <h2 className="b-h2">Folder for this chat</h2>
      <p className="b-sheet-p">Agents read files from here and save new ones here.</p>
      <ul className="b-hits b-tall b-flat">
        {[folder, ...others].map((dir) => (
          <li key={dir}>
            <button
              type="button"
              aria-current={dir === folder || undefined}
              onClick={() => (dir === folder ? onClose() : void pick(dir))}
            >
              <Icon name="folder" />
              <span>
                <b>{folderName(dir)}</b>
                <small className="b-break">{dir}</small>
              </span>
              {dir === folder && <Icon name="check" className="b-s" />}
            </button>
          </li>
        ))}
      </ul>
      <div className="b-act">
        <Btn look="primary" onClick={() => void choose()}>
          Choose another folder
        </Btn>
        <Btn icon="folder" onClick={() => void window.electron.openDirectoryInExplorer(folder)}>
          Open it
        </Btn>
      </div>
    </Sheet>
  );
}
