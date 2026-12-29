import { useState } from 'react';
import type { SpaceView } from '../threads/types';
import { MoreMenu } from '../menu';
import { Btn, Field, Icon, Sheet } from '../ui';
import { setViews, useSpace } from '../workflows/store';
import { suggestText } from './ask';
import { ExhibitView } from './ExhibitView';
import { useHere } from './here';
import { useArtifacts, useLibrary } from './library';
import { setPanel } from './panel';
import { ArtifactFace, FileFace } from './Preview';
import { exhibitOfArtifact, exhibitOfFile, type Exhibit } from './stage';
import { useOpen } from './useOpen';

const MOST = 60;

function Picker({ onPick, onClose }: { onPick: (exhibit: Exhibit) => void; onClose: () => void }) {
  const { place } = useHere();
  const artifacts = useArtifacts();
  const { library } = useLibrary();
  const files = (library?.files ?? [])
    .filter(({ brandId }) => brandId === (place?.id ?? ''))
    .slice(0, MOST);
  return (
    <Sheet label="Pin an artifact" onClose={onClose}>
      <h2 className="b-h2">Pin an artifact</h2>
      <p className="b-sheet-p">It stays in this tab and shows every change your agents make.</p>
      <ul className="b-hits b-tall b-flat">
        {artifacts.map((artifact) => (
          <li key={artifact.id}>
            <button type="button" onClick={() => onPick(exhibitOfArtifact(artifact))}>
              <ArtifactFace artifact={artifact} />
              <span>{artifact.title}</span>
            </button>
          </li>
        ))}
        {files.map((file) => (
          <li key={file.path}>
            <button type="button" onClick={() => onPick(exhibitOfFile(file))}>
              <FileFace path={file.path} name={file.name} version={file.changedAt} />
              <span>{file.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {artifacts.length + files.length === 0 && (
        <p className="b-none">Your agents have not made a file yet.</p>
      )}
    </Sheet>
  );
}

/** A tab the user made, for one thing that should stay in view. */
export function CustomTab({ view }: { view: SpaceView }) {
  const { placeId } = useHere();
  const views = useSpace().views[placeId] ?? [];
  const artifacts = useArtifacts();
  const open = useOpen();
  const [asking, setAsking] = useState<'pick' | 'name' | null>(null);
  const [name, setName] = useState(view.title);
  const close = () => setAsking(null);

  const change = (patch: Partial<SpaceView>) =>
    void setViews(
      placeId,
      views.map((item) => (item.id === view.id ? { ...item, ...patch } : item))
    );
  const remove = () => {
    setPanel({ tab: 'threads' });
    void setViews(
      placeId,
      views.filter(({ id }) => id !== view.id)
    );
  };

  const artifact = artifacts.find(({ files }) => files.some(({ path }) => path === view.file));
  const exhibit = artifact
    ? exhibitOfArtifact(artifact)
    : view.file
      ? exhibitOfFile({ path: view.file, name: view.file.split(/[\\/]/).pop()! })
      : null;

  return (
    <>
      <div className="b-panel-tools">
        <h2>{view.title}</h2>
        <span className="b-grow" />
        {exhibit && (
          <Btn icon="expand" onClick={() => open([exhibit], exhibit.id, artifact?.session)}>
            Open large
          </Btn>
        )}
        <MoreMenu
          label={`More for ${view.title}`}
          items={[
            { icon: 'edit', label: 'Rename the tab', onSelect: () => setAsking('name') },
            { icon: 'pin', label: 'Pin another artifact', onSelect: () => setAsking('pick') },
            { icon: 'x', label: 'Remove the tab', onSelect: remove },
          ]}
        />
      </div>
      {exhibit ? (
        <div className="b-view-room">
          <ExhibitView exhibit={exhibit} />
        </div>
      ) : (
        <div className="b-blank">
          <Icon name="pin" />
          <b>Nothing here yet</b>
          <p>
            Pin an artifact to keep it in view, or ask Brandy to make one, such as a content
            calendar that agents keep up to date.
          </p>
          <div className="b-act">
            <Btn onClick={() => setAsking('pick')}>Pin an artifact</Btn>
            <Btn look="primary" onClick={() => suggestText('Make me a page that shows ')}>
              Ask Brandy
            </Btn>
          </div>
        </div>
      )}
      {asking === 'pick' && (
        <Picker
          onClose={close}
          onPick={({ title, files }) => {
            change({ file: files[0].path, title: view.file ? view.title : title });
            close();
          }}
        />
      )}
      {asking === 'name' && (
        <Sheet label="Rename the tab" onClose={close}>
          <form
            className="b-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) change({ title: name.trim() });
              close();
            }}
          >
            <h2 className="b-h2">Rename the tab</h2>
            <Field label="Name">
              <input
                className="b-input"
                data-first
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <div className="b-act b-end">
              <Btn onClick={close}>Cancel</Btn>
              <Btn type="submit" look="primary" disabled={!name.trim()}>
                Rename
              </Btn>
            </div>
          </form>
        </Sheet>
      )}
    </>
  );
}
