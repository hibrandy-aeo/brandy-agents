import { acpChatSessionStore } from '../../../acp/chatSessionStore';
import type { Artifact } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { cn } from '../../../utils';
import { errorMessage } from '../../../utils/conversionUtils';
import { MoreMenu } from '../menu';
import { isOnThisComputer } from '../modelNames';
import { ArtifactFace, FileFace, isPicture } from '../space/Preview';
import { exhibitOfArtifact } from '../space/stage';
import { useOpen } from '../space/useOpen';
import { describeArtifact } from './words';

const SIDE_BY_SIDE = 4;

const act = (work: Promise<void>, title: string) =>
  void work.catch((e) => toastError({ title, msg: errorMessage(e, 'It may have been moved.') }));

function Look({ artifact }: { artifact: Artifact }) {
  const pictures = artifact.files.filter(({ name }) => isPicture(name));
  if (pictures.length < 2) return <ArtifactFace artifact={artifact} />;
  return (
    <span className="b-pictrow">
      {pictures.slice(0, SIDE_BY_SIDE).map(({ path, name }) => (
        <FileFace key={path} path={path} name={name} version={artifact.madeAt} />
      ))}
    </span>
  );
}

function ArtifactCard({
  artifact,
  sessionId,
  onOpen,
}: {
  artifact: Artifact;
  sessionId: string;
  onOpen: () => void;
}) {
  const { title, files, session } = artifact;
  const maker = [session, sessionId]
    .map((id) => id && acpChatSessionStore.getSnapshot(id)?.session?.provider_name)
    .find(Boolean);
  const [first] = files;
  return (
    <li className="b-artifact">
      <button type="button" onClick={onOpen} aria-label={`Open ${title}`}>
        <Look artifact={artifact} />
        <span className="b-artifact-t">
          <b>{title}</b>
          <small>{describeArtifact(artifact)}</small>
          {maker && isOnThisComputer(maker) && <small>Check the facts before you post</small>}
        </span>
      </button>
      <MoreMenu
        label={`More for ${title}`}
        items={[
          {
            icon: 'folder',
            label: 'Show in its folder',
            onSelect: () =>
              act(window.electron.brandy.files.reveal(first.path), 'The folder did not open'),
          },
          {
            icon: 'out',
            label: 'Open in its own app',
            onSelect: () => act(window.electron.brandy.files.open(first.path), 'It did not open'),
          },
        ]}
      />
    </li>
  );
}

/** What the work came to, with a look at each file. They open inside the app. */
export function ArtifactCards({
  artifacts,
  sessionId,
}: {
  artifacts: Artifact[];
  sessionId: string;
}) {
  const open = useOpen();
  return (
    <ul className={cn('b-artifacts', artifacts.length > 1 && 'b-several')} aria-label="Files">
      {artifacts.map((artifact) => (
        <ArtifactCard
          key={artifact.id}
          artifact={artifact}
          sessionId={sessionId}
          onOpen={() =>
            open(artifacts.map(exhibitOfArtifact), artifact.id, artifact.session ?? sessionId)
          }
        />
      ))}
    </ul>
  );
}
