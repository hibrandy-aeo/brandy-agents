import { useEffect, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import type { LibraryFile, LibraryFolder, Room } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { cn } from '../../../utils';
import { errorMessage } from '../../../utils/conversionUtils';
import { whenOf } from '../days';
import { MoreMenu, type MenuItem } from '../menu';
import { ProjectSheet } from '../projects/ProjectSheet';
import { listSkills, type Skill } from '../skills/skills';
import { SmallApps } from '../SmallApps';
import { fromTool, toolNamed } from '../tools/connect';
import { ConnectSheet } from '../tools/ConnectSheet';
import type { Tool } from '../tools/catalog';
import { Btn, Confirm, Field, gb, Icon, IconBtn, Problem, Sheet } from '../ui';
import { savePlace, setPins, useInstructions, useSpace } from '../workflows/store';
import { useHere } from './here';
import { reloadLibrary, useLibrary } from './library';
import { FileFace } from './Preview';
import { canShow } from './fileLinks';
import { exhibitOfFile } from './stage';
import { useOpen } from './useOpen';
import { useKept } from '../kept';

const PAGE = 100;
const DRAGGED = 'application/x-brandy-file';
const CLOUD_DRIVES = ['Google Drive', 'Dropbox', 'Box', 'OneDrive'];

type Kind = 'all' | 'documents' | 'pictures' | 'videos';
const KINDS: Record<Kind, { label: string; test: RegExp }> = {
  all: { label: 'All types', test: /./ },
  documents: { label: 'Documents', test: /\.(pdf|docx?|md|markdown|txt|html?|csv|xlsx?|pptx?)$/i },
  pictures: { label: 'Pictures', test: /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i },
  videos: { label: 'Videos', test: /\.(mp4|webm|mov)$/i },
};
type Order = 'date' | 'name';

const minute = (at: number) => Math.floor(at / 60_000);

/** Newest first. Files of one set were saved together, so those follow their names. */
const byDate = (a: { name: string; changedAt: number }, b: { name: string; changedAt: number }) =>
  minute(b.changedAt) - minute(a.changedAt) || byName(a, b);
const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

const files = () => window.electron.brandy.files;

const act = (work: Promise<unknown>, title: string) =>
  void work
    .then(reloadLibrary)
    .catch((e) => toastError({ title, msg: errorMessage(e, 'Try again.') }));

function useRoom(): Room | null {
  const { placeId } = useHere();
  const { library } = useLibrary();
  const [room, setRoom] = useKept<Room | null>(`room of ${placeId}`, null);
  useEffect(() => {
    let current = true;
    files()
      .room()
      .then((next) => current && setRoom(next))
      .catch(() => current && setRoom(null));
    return () => {
      current = false;
    };
  }, [placeId, library, setRoom]);
  return room;
}

/** The two things every agent works from, besides the files. */
function Cards() {
  const navigate = useNavigate();
  const { project } = useHere();
  const [editing, setEditing] = useState(false);
  const general = useInstructions();
  const instructions = project ? project.instructions : general;
  const [skills, setSkills] = useKept<Skill[] | null>('skills', null);
  useEffect(() => {
    void listSkills().then(setSkills, () => {});
  }, [setSkills]);
  return (
    <div className="b-cards">
      <button
        type="button"
        onClick={() =>
          project ? setEditing(true) : navigate('/brand', { state: { tab: 'instructions' } })
        }
      >
        <Icon name="edit" />
        <b>Instructions</b>
        <small>
          {instructions ||
            (project
              ? 'What agents should know and do in this project'
              : 'Tell every agent how you like things done')}
        </small>
      </button>
      <button type="button" onClick={() => navigate('/plugins?show=skills')}>
        <Icon name="book" />
        <b>Skills</b>
        <small>
          {skills === null
            ? 'What your agents know how to do'
            : `${skills.length} ready for your agents`}
        </small>
      </button>
      {editing && (
        <ProjectSheet
          project={project}
          onDone={() => setEditing(false)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function NewFolder({ parent, onClose }: { parent: string; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Sheet label="New folder" onClose={onClose}>
      <form
        className="b-form"
        onSubmit={(event) => {
          event.preventDefault();
          act(files().newFolder(parent, name.trim()), 'The folder was not made');
          onClose();
        }}
      >
        <h2 className="b-h2">New folder</h2>
        <Field label="Name">
          <input
            className="b-input"
            data-first
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" look="primary" disabled={!name.trim()}>
            Make the folder
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}

export function ContextTab() {
  const navigate = useNavigate();
  const open = useOpen();
  const { place, placeId } = useHere();
  const { library, error } = useLibrary();
  const pins = useSpace().pins[placeId] ?? [];
  const room = useRoom();
  const [folder, setFolder] = useState<LibraryFolder | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('all');
  const [order, setOrder] = useState<Order>('date');
  const [shown, setShown] = useState(PAGE);
  const [naming, setNaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<LibraryFile | null>(null);
  const [unlinking, setUnlinking] = useState<LibraryFolder | null>(null);
  const [connecting, setConnecting] = useState<Tool | null>(null);
  const [over, setOver] = useState<'pins' | 'files' | null>(null);

  useEffect(() => setFolder(null), [placeId]);

  const owner = place?.id ?? '';
  const allFiles = (library?.files ?? []).filter((file) => file.brandId === owner);
  const allFolders = (library?.folders ?? []).filter((item) => item.brandId === owner);
  const places = new Map(allFolders.map((item) => [item.path, item]));
  const here = folder ? places.get(folder.path) : undefined;
  const isHere = (parent: string) => (here ? parent === here.path : !places.has(parent));

  const words = (query ?? '').trim().toLowerCase();
  const found = (name: string) =>
    words.split(/\s+/).every((word) => name.toLowerCase().includes(word));
  const sort = order === 'date' ? byDate : byName;
  const folders = allFolders
    .filter((item) => (words ? found(item.name) : kind === 'all' && isHere(item.parent)))
    .sort(sort);
  const rows = allFiles
    .filter((file) => KINDS[kind].test.test(file.name))
    .filter((file) => (words ? found(file.name) : kind !== 'all' || isHere(file.parent)))
    .sort(sort);
  const pinned = pins
    .map((path) => allFiles.find((file) => file.path === path))
    .filter((file): file is LibraryFile => !!file);
  const count = (id: Kind) => allFiles.filter(({ name }) => KINDS[id].test.test(name)).length;

  const target = async () => here?.path ?? place?.dir ?? window.electron.brandy.defaultFolder();
  const add = async (paths?: string[]) => {
    const to = await target();
    act(files().add(to, paths), 'The files were not added');
  };

  const pin = (path: string) => void setPins(placeId, [...new Set([...pins, path])]);
  const unpin = (path: string) =>
    void setPins(
      placeId,
      pins.filter((other) => other !== path)
    );

  const link = async () => {
    const dir = await window.electron.brandy.chooseFolder('Folder to link');
    if (!dir || !place || place.folders?.includes(dir)) return;
    act(savePlace({ ...place, folders: [...(place.folders ?? []), dir] }), 'It was not linked');
  };
  const unlink = (item: LibraryFolder) =>
    act(
      savePlace({
        ...place!,
        folders: (place!.folders ?? []).filter((dir) => dir !== item.path),
      }),
      'It is still linked'
    );

  const show = (file: LibraryFile, among: LibraryFile[]) => {
    if (!canShow(file.name)) {
      act(files().open(file.path), 'It did not open');
      return;
    }
    open(among.filter(({ name }) => canShow(name)).map(exhibitOfFile), file.path);
  };

  const onDrop = (event: DragEvent, to: 'pins' | 'files') => {
    event.preventDefault();
    setOver(null);
    const path = event.dataTransfer.getData(DRAGGED);
    if (path) {
      if (to === 'pins') pin(path);
      return;
    }
    const paths = [...event.dataTransfer.files].map(window.electron.getPathForFile).filter(Boolean);
    if (paths.length > 0) void add(paths);
  };
  const dropZone = (id: 'pins' | 'files') => ({
    'data-drop-zone': 'true',
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setOver(id);
    },
    onDragLeave: () => setOver(null),
    onDrop: (event: DragEvent) => onDrop(event, id),
  });

  const drives = CLOUD_DRIVES.map(toolNamed).filter((tool): tool is Tool => !!tool);
  const addItems: MenuItem[] = [
    { icon: 'up', label: 'Add files from this computer', onSelect: () => void add() },
    { icon: 'folder', label: 'New folder', onSelect: () => void target().then(setNaming) },
  ];
  if (place) {
    addItems.push({
      icon: 'link',
      label: 'Link a folder on this computer',
      onSelect: () => void link(),
    });
  }
  addItems.push(
    ...drives.map((tool): MenuItem => ({
      icon: 'plug',
      label: `Connect ${tool.name}`,
      onSelect: () => setConnecting(tool),
    }))
  );

  const fileMenu = (file: LibraryFile): MenuItem[] => [
    pins.includes(file.path)
      ? { icon: 'x', label: 'Unpin', onSelect: () => unpin(file.path) }
      : { icon: 'pin', label: 'Pin to the top', onSelect: () => pin(file.path) },
    {
      icon: 'threads',
      label: 'Use it in a new thread',
      onSelect: () =>
        navigate('/pair', { state: { draft: `Work with the file "${file.path}": ` } }),
    },
    {
      icon: 'out',
      label: 'Open in its own app',
      onSelect: () => act(files().open(file.path), 'It did not open'),
    },
    {
      icon: 'folder',
      label: 'Show in its folder',
      onSelect: () => act(files().reveal(file.path), 'The folder did not open'),
    },
    { icon: 'bin', label: 'Delete', onSelect: () => setDeleting(file) },
  ];

  const row = (file: LibraryFile, among: LibraryFile[]) => (
    <li key={file.path}>
      <button
        type="button"
        className="b-filerow"
        title={file.path}
        draggable
        onDragStart={(event) => event.dataTransfer.setData(DRAGGED, file.path)}
        onClick={() => show(file, among)}
      >
        <FileFace path={file.path} name={file.name} version={file.changedAt} />
        <span>{file.name}</span>
        <time dateTime={new Date(file.changedAt).toISOString()}>{whenOf(file.changedAt)}</time>
      </button>
      <MoreMenu label={`More for ${file.name}`} items={fileMenu(file)} />
    </li>
  );

  const parent = here && places.get(here.parent);

  return (
    <div className="b-context">
      <div className="b-panel-tools">
        {query === null ? (
          <>
            {here ? (
              <>
                <IconBtn
                  icon="back"
                  label={`Back to ${parent?.name ?? 'all files'}`}
                  onClick={() => setFolder(parent ?? null)}
                />
                <h2 title={here.path}>{here.name}</h2>
              </>
            ) : (
              <h2>All files</h2>
            )}
            <span className="b-grow" />
            <SmallApps />
            <MoreMenu
              label="Add files"
              button={<IconBtn icon="plus" label="Add files" />}
              items={addItems}
            />
            <IconBtn icon="search" label="Search files" onClick={() => setQuery('')} />
          </>
        ) : (
          <div className="b-searchbox">
            <Icon name="search" />
            <input
              autoFocus
              value={query}
              placeholder="Search files"
              aria-label="Search files"
              onChange={(event) => {
                setQuery(event.target.value);
                setShown(PAGE);
              }}
              onKeyDown={(event) => event.key === 'Escape' && setQuery(null)}
            />
            <IconBtn icon="x" label="Close the search" onClick={() => setQuery(null)} />
          </div>
        )}
        <MoreMenu
          label="Filter and sort"
          button={
            <IconBtn
              icon="filter"
              label={`Filter and sort: ${KINDS[kind].label}`}
              className={cn(kind !== 'all' && 'b-on')}
            />
          }
          items={[
            ...(Object.keys(KINDS) as Kind[]).map((id, index): MenuItem => ({
              icon: id === kind ? 'check' : 'file',
              label: `${KINDS[id].label} (${count(id)})`,
              heading: index === 0 ? 'Type' : undefined,
              onSelect: () => setKind(id),
            })),
            {
              icon: order === 'date' ? 'check' : 'history',
              label: 'Newest first',
              heading: 'Sort by',
              onSelect: () => setOrder('date'),
            },
            {
              icon: order === 'name' ? 'check' : 'edit',
              label: 'Name',
              onSelect: () => setOrder('name'),
            },
          ]}
        />
      </div>

      {error && <Problem onRetry={reloadLibrary}>{error}</Problem>}

      {!words && !here && (
        <>
          <Cards />
          <section className={cn('b-pins', over === 'pins' && 'b-dropping')} {...dropZone('pins')}>
            <h3 className="b-small-h">Pinned</h3>
            {pinned.length > 0 ? (
              <ul className="b-files">{pinned.map((file) => row(file, pinned))}</ul>
            ) : (
              <p className="b-dropme">Drag a file here to pin it</p>
            )}
          </section>
        </>
      )}

      <section
        className={cn('b-shelf', over === 'files' && 'b-dropping')}
        aria-label="Files"
        {...dropZone('files')}
      >
        <div className="b-files-h">
          <span>Name</span>
          <span>Changed</span>
        </div>
        <ul className="b-files">
          {folders.map((item) => (
            <li key={item.path}>
              <button
                type="button"
                className="b-filerow"
                title={item.path}
                disabled={item.away}
                onClick={() => {
                  setFolder(item);
                  setQuery(null);
                }}
              >
                <Icon name="folder" />
                <span>
                  {item.name}
                  {item.linked && (
                    <small>{item.away ? 'Not connected right now' : 'Linked folder'}</small>
                  )}
                </span>
                {!item.linked && (
                  <time dateTime={new Date(item.changedAt).toISOString()}>
                    {whenOf(item.changedAt)}
                  </time>
                )}
              </button>
              {item.linked && (
                <MoreMenu
                  label={`More for ${item.name}`}
                  items={[
                    { icon: 'x', label: 'Remove the link', onSelect: () => setUnlinking(item) },
                  ]}
                />
              )}
            </li>
          ))}
          {rows.slice(0, shown).map((file) => row(file, rows))}
        </ul>
        {rows.length > shown && (
          <button type="button" className="b-link b-more" onClick={() => setShown(shown + PAGE)}>
            Show more
          </button>
        )}
        {library && folders.length + rows.length === 0 && (
          <p className="b-dropme">
            {words
              ? `No file is called “${query!.trim()}”.`
              : 'Drop files here, or ask an agent to make one.'}
          </p>
        )}
      </section>

      {room && (
        <footer className="b-roomleft">
          <span>{gb(room.free)} free on this drive</span>
          <i className="b-meter" aria-hidden="true">
            <i style={{ width: `${Math.round((1 - room.free / room.total) * 100)}%` }} />
          </i>
        </footer>
      )}

      {naming && <NewFolder parent={naming} onClose={() => setNaming(null)} />}
      {connecting && (
        <ConnectSheet item={fromTool(connecting)} onClose={() => setConnecting(null)} />
      )}
      {deleting && (
        <Confirm
          title={`Delete ${deleting.name}?`}
          text="It goes to the bin of this computer, so you can still get it back from there."
          action="Delete file"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            act(files().trash(deleting.path), 'The file is still there');
            setDeleting(null);
          }}
        />
      )}
      {unlinking && (
        <Confirm
          title={`Remove the link to ${unlinking.name}?`}
          text="Your agents no longer see this folder. Nothing in it is deleted."
          action="Remove the link"
          onClose={() => setUnlinking(null)}
          onConfirm={() => {
            unlink(unlinking);
            setUnlinking(null);
          }}
        />
      )}
    </div>
  );
}
