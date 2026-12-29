import { useMemo } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { MAKEABLE } from '../library/make';
import { Btn, Icon, IconBtn } from '../ui';
import { timeAgo } from '../workflows/text';
import { suggestText } from './ask';
import { useMadeHere } from './made';
import { MadeFace } from './Preview';
import { closeStage, exhibitOfFile, openStage } from './stage';

const MOST = 6;

/** The room beside a thread before anything is open in it. In a narrow window it covers the thread. */
export function Shelf({ thread, covers }: { thread: string; covers: boolean }) {
  const made = useMadeHere();
  const { title, shown } = useMemo(() => {
    const own = made.filter(({ session }) => session === thread);
    return own.length > 0
      ? { title: 'Made in this chat', shown: own }
      : { title: 'Recent', shown: made.slice(0, MOST) };
  }, [made, thread]);
  const exhibits = shown.map(({ exhibit }) => exhibit);

  const choose = async () => {
    try {
      const path = await window.electron.brandy.files.choose();
      if (!path) return;
      const exhibit = exhibitOfFile({ path, name: path.split(/[\\/]/).pop()! });
      openStage(thread, [exhibit], exhibit.id);
    } catch (e) {
      toastError({ title: 'The file did not open', msg: errorMessage(e, 'Try another one.') });
    }
  };

  return (
    <section className="b-page b-stage-in" aria-label="Beside this chat">
      <header className="b-job-h">
        <span className="b-grow" />
        <IconBtn icon="x" label="Close it" onClick={closeStage} />
      </header>
      <div className="b-beside-room">
        <div>
          <h2>Make something new</h2>
          <ul className="b-beside-make">
            {MAKEABLE.map(({ id, icon, label, draft }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    if (covers) closeStage();
                    suggestText(draft);
                  }}
                >
                  <Icon name={icon} />
                  {label}
                </button>
              </li>
            ))}
          </ul>
          {shown.length > 0 && (
            <>
              <h2>{title}</h2>
              <ul className="b-beside-files">
                {shown.map((item) => (
                  <li key={item.exhibit.id}>
                    <button
                      type="button"
                      title={item.exhibit.title}
                      onClick={() => openStage(thread, exhibits, item.exhibit.id)}
                    >
                      <MadeFace made={item} />
                      <span>{item.exhibit.title}</span>
                      <small>{timeAgo(new Date(item.at).toISOString())}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Btn icon="folder" onClick={() => void choose()}>
            Open a file
          </Btn>
          <p className="b-dim">Files, pages and pictures open here, next to the chat.</p>
        </div>
      </div>
    </section>
  );
}
