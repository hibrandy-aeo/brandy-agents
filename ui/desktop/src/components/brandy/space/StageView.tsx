import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { MoreMenu, type MenuItem } from '../menu';
import { IconBtn } from '../ui';
import { newId, setPins, setViews, useSpace } from '../workflows/store';
import { ExhibitView } from './ExhibitView';
import { useHere } from './here';
import { showTab } from './panel';
import { closeStage, moveStage, type StageState } from './stage';

const act = (work: Promise<void>, title: string) =>
  void work.catch((e) => toastError({ title, msg: errorMessage(e, 'It may have been moved.') }));

/** Something the agents made, in large, with the thread it came from beside it. */
export function Stage({ stage }: { stage: StageState }) {
  const navigate = useNavigate();
  const { placeId } = useHere();
  const { pins, views } = useSpace();
  const { exhibits, at } = stage;
  const exhibit = exhibits[at];
  const [first] = exhibit.files;
  const box = useRef<HTMLElement>(null);
  const many = exhibits.length > 1;

  useEffect(() => box.current?.focus({ preventScroll: true }), [exhibit.id]);

  // The reply box usually has the focus, so Escape has to work from everywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const busy = document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]');
      if (event.key === 'Escape' && !busy) closeStage();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const pinned = pins[placeId] ?? [];
  const keepInView = async () => {
    const id = newId('view');
    await setViews(placeId, [
      ...(views[placeId] ?? []),
      { id, title: exhibit.title, file: first.path },
    ]);
    closeStage();
    showTab(`view:${id}`);
    navigate('/');
  };

  const items: MenuItem[] = [
    ...exhibit.files.slice(0, 4).map(({ path, name }): MenuItem => ({
      icon: 'out',
      label: `Open ${name}`,
      onSelect: () => act(window.electron.brandy.files.open(path), 'It did not open'),
    })),
    {
      icon: 'folder',
      label: 'Show in its folder',
      onSelect: () =>
        act(window.electron.brandy.files.reveal(first.path), 'The folder did not open'),
    },
    pinned.includes(first.path)
      ? {
          icon: 'x',
          label: 'Unpin',
          onSelect: () =>
            void setPins(
              placeId,
              pinned.filter((path) => path !== first.path)
            ),
        }
      : {
          icon: 'pin',
          label: 'Pin to Context',
          onSelect: () => void setPins(placeId, [...pinned, first.path]),
        },
    { icon: 'plus', label: 'Keep it in a tab', onSelect: () => void keepInView() },
  ];

  return (
    <section
      ref={box}
      className="b-page b-stage-in"
      aria-label={exhibit.title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'ArrowRight') moveStage(at + 1);
        if (event.key === 'ArrowLeft') moveStage(at - 1);
      }}
    >
      <header className="b-job-h">
        <h1 title={exhibit.title}>{exhibit.title}</h1>
        <MoreMenu label={`More for ${exhibit.title}`} items={items} align="start" />
        <span className="b-grow" />
        {many && (
          <>
            <MoreMenu
              label="Everything here"
              button={
                <button type="button" className="b-of-many">
                  {at + 1} of {exhibits.length}
                </button>
              }
              items={exhibits.map(({ title }, index): MenuItem => ({
                icon: index === at ? 'check' : 'file',
                label: title,
                onSelect: () => moveStage(index),
              }))}
            />
            <IconBtn
              icon="back"
              label="The one before"
              disabled={at === 0}
              onClick={() => moveStage(at - 1)}
            />
            <IconBtn
              icon="right"
              label="The next one"
              disabled={at === exhibits.length - 1}
              onClick={() => moveStage(at + 1)}
            />
          </>
        )}
        <IconBtn icon="x" label="Close it" onClick={closeStage} />
      </header>
      <div className="b-stage-b" key={exhibit.id}>
        <ExhibitView exhibit={exhibit} />
      </div>
    </section>
  );
}
