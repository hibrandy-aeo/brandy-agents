import { useRef, useState } from 'react';
import type { Project } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { cn } from '../../../utils';
import { errorMessage } from '../../../utils/conversionUtils';
import type { IconName } from '../marks';
import { MoreMenu } from '../menu';
import { Btn, Field, Icon, IconBtn, Sheet } from '../ui';
import { refreshAutomations } from '../workflows/automations';
import { newId, NO_BRAND, openPlace, saveProject, useBrands } from '../workflows/store';
import { iconOf, PROJECT_ICONS } from './icons';

const nameOf = (path: string) => path.split(/[\\/]/).at(-1) || path;

function IconPicker({ value, onChange }: { value: IconName; onChange: (icon: IconName) => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="b-emblem"
        aria-label="Choose an icon"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={value} />
      </button>
      {open && (
        <div className="b-emblems" role="group" aria-label="Icons">
          {PROJECT_ICONS.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-pressed={name === value}
              onClick={() => {
                onChange(name);
                setOpen(false);
                button.current?.focus();
              }}
            >
              <Icon name={name} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Context({ paths, onChange }: { paths: string[]; onChange: (paths: string[]) => void }) {
  const [over, setOver] = useState(false);
  const add = (more: string[]) => onChange([...new Set([...paths, ...more.filter(Boolean)])]);
  const files = () => void window.electron.brandy.projects.chooseFiles().then(add);
  const folder = () =>
    void window.electron.brandy.chooseFolder('Folder to link').then((dir) => add(dir ? [dir] : []));

  return (
    <div className="b-fieldset">
      <span>
        Context <small>(optional)</small>
      </span>
      <div
        className={cn('b-drop b-small', over && 'b-over-it')}
        data-drop-zone="true"
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          add([...event.dataTransfer.files].map((file) => window.electron.getPathForFile(file)));
        }}
      >
        <span>Drop in files or folders</span>
        <MoreMenu
          label="Add files or a folder"
          button={
            <button type="button" className="b-link">
              or add them here
            </button>
          }
          items={[
            { icon: 'file', label: 'Choose files', onSelect: files },
            { icon: 'folder', label: 'Link a folder', onSelect: folder },
          ]}
        />
      </div>
      {paths.length > 0 && (
        <ul className="b-plugrows">
          {paths.map((path) => (
            <li key={path}>
              <span className="b-row-main">
                <Icon name="file" />
                <span title={path}>{nameOf(path)}</span>
              </span>
              <IconBtn
                icon="x"
                label={`Take out ${nameOf(path)}`}
                onClick={() => onChange(paths.filter((other) => other !== path))}
              />
            </li>
          ))}
        </ul>
      )}
      <small>Files are copied into the project. A folder stays where it is.</small>
    </div>
  );
}

/** For a new project, or to change one. */
export function ProjectSheet({
  project,
  onDone,
  onClose,
}: {
  project?: Project;
  onDone: () => void;
  onClose: () => void;
}) {
  const { current: brand } = useBrands();
  const [name, setName] = useState(project?.name ?? '');
  const [icon, setIcon] = useState<IconName>(project ? iconOf(project) : PROJECT_ICONS[0]);
  const [goal, setGoal] = useState(project?.goal ?? '');
  const [instructions, setInstructions] = useState(project?.instructions ?? '');
  const [paths, setPaths] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const title = project ? 'Project settings' : 'New project';

  const create = async (words: Pick<Project, 'name' | 'icon' | 'goal' | 'instructions'>) => {
    const owner = brand?.id ?? NO_BRAND;
    const place = await window.electron.brandy.projects.make(owner, words.name, paths);
    const id = newId('project');
    const now = new Date().toISOString();
    await saveProject({
      id,
      brand: owner,
      ...words,
      ...place,
      pinned: true,
      createdAt: now,
      openedAt: now,
    });
    await openPlace(id);
  };

  const save = async () => {
    setBusy(true);
    const words = {
      name: name.trim(),
      icon,
      goal: goal.trim(),
      instructions: instructions.trim(),
    };
    try {
      if (project) {
        await saveProject({ ...project, ...words });
        await refreshAutomations(({ brandId }) => brandId === project.id);
      } else await create(words);
      onDone();
    } catch (e) {
      toastError({
        title: project ? 'The project was not saved' : 'The project was not made',
        msg: errorMessage(e, 'Try again.'),
      });
      setBusy(false);
    }
  };

  return (
    <Sheet label={title} onClose={onClose}>
      <form
        className="b-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <header className="b-sheet-h">
          <h2 className="b-h2">{title}</h2>
          <IconBtn icon="x" label="Close" onClick={onClose} />
        </header>
        <div className="b-fieldset">
          <label htmlFor="b-project-name">Name</label>
          <div className="b-emblemed">
            <IconPicker value={icon} onChange={setIcon} />
            <input
              id="b-project-name"
              className="b-input"
              data-first
              value={name}
              maxLength={80}
              placeholder="Spring launch"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        </div>
        <Field label="What do you want to work on? (optional)">
          <textarea
            className="b-input b-area"
            rows={3}
            value={goal}
            placeholder="Launch the spring range in March, with posts, emails and a landing page"
            onChange={(event) => setGoal(event.target.value)}
          />
        </Field>
        {project ? (
          <Field
            label="Instructions (optional)"
            help="Agents follow these in this project only, on top of your instructions for all work."
          >
            <textarea
              className="b-input b-area"
              rows={5}
              value={instructions}
              placeholder={'Always link to the spring page.\nOffer three headlines for every post.'}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </Field>
        ) : (
          <Context paths={paths} onChange={setPaths} />
        )}
        {brand && !project && (
          <p className="b-note">It is for {brand.name}, so your agents already know the brand.</p>
        )}
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" look="primary" disabled={!name.trim() || busy}>
            {project ? 'Save changes' : 'Create project'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
