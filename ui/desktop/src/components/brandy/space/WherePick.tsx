import { useState } from 'react';
import { MoreMenu, type MenuItem } from '../menu';
import { iconOf } from '../projects/icons';
import { ProjectSheet } from '../projects/ProjectSheet';
import { Icon } from '../ui';
import { openPlace } from '../workflows/store';
import { useHere } from './here';

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** Which brand, project or folder a new chat works in. */
export function WherePick({
  folder,
  onFolder,
}: {
  /** One the user picked in place of that of the brand. */
  folder: string | null;
  onFolder: (folder: string | null) => void;
}) {
  const { place, places } = useHere();
  const [adding, setAdding] = useState(false);

  const choose = async () => {
    const { canceled, filePaths } = await window.electron.directoryChooser();
    if (!canceled && filePaths[0]) onFolder(filePaths[0]);
  };
  const isHere = (id: string) => !folder && id === place?.id;
  const pick = (id: string) => {
    onFolder(null);
    void openPlace(id);
  };

  return (
    <>
      <MoreMenu
        label="Where to work"
        align="start"
        button={
          <button type="button" className="b-chip b-where-pick" title="Where to work">
            <Icon
              name={folder ? 'folder' : place && 'brand' in place ? iconOf(place) : 'brand'}
              className="b-s"
            />
            <span>{folder ? folderName(folder) : (place?.name ?? 'Project or folder')}</span>
            <Icon name="down" className="b-s" />
          </button>
        }
        items={[
          ...places.map((one): MenuItem => ({
            icon: isHere(one.id) ? 'check' : 'brand' in one ? iconOf(one) : 'brand',
            label: one.name,
            onSelect: () => pick(one.id),
          })),
          {
            icon: 'plus',
            label: 'New project',
            apart: places.length > 0,
            onSelect: () => setAdding(true),
          },
          { icon: 'folder', label: 'Choose a folder', onSelect: () => void choose() },
        ]}
      />
      {adding && <ProjectSheet onClose={() => setAdding(false)} onDone={() => setAdding(false)} />}
    </>
  );
}
