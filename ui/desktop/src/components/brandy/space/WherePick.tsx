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
  general,
  onGeneral,
}: {
  /** One the user picked in place of that of the brand. */
  folder: string | null;
  onFolder: (folder: string | null) => void;
  /** It belongs to no brand. */
  general: boolean;
  onGeneral: (general: boolean) => void;
}) {
  const { brand, place, places } = useHere();
  const [adding, setAdding] = useState(false);

  const choose = async () => {
    const { canceled, filePaths } = await window.electron.directoryChooser();
    if (!canceled && filePaths[0]) onFolder(filePaths[0]);
  };
  const isHere = (id: string) => !folder && !general && id === place?.id;
  const pick = (id: string) => {
    onFolder(null);
    onGeneral(false);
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
              name={
                folder
                  ? 'folder'
                  : general
                    ? 'chat'
                    : place && 'brand' in place
                      ? iconOf(place)
                      : 'brand'
              }
              className="b-s"
            />
            <span>
              {folder
                ? folderName(folder)
                : general
                  ? 'General chat'
                  : (place?.name ?? 'Project or folder')}
            </span>
            <Icon name="down" className="b-s" />
          </button>
        }
        items={[
          ...(brand
            ? [
                {
                  icon: general && !folder ? ('check' as const) : ('chat' as const),
                  label: 'General chat',
                  hint: 'no brand',
                  onSelect: () => {
                    onFolder(null);
                    onGeneral(true);
                  },
                },
              ]
            : []),
          ...places.map((one): MenuItem => ({
            icon: isHere(one.id) ? 'check' : 'brand' in one ? iconOf(one) : 'brand',
            label: one.name,
            apart: !!brand && one === places[0],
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
