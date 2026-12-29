import { useEffect, useRef, useState } from 'react';
import type { Terminal } from '../../../brandy/api';
import { Btn, IconBtn } from '../ui';
import { suggestText } from '../space/ask';
import { closeTerminal } from './terminals';

const loadScreen = () => import('./screen');

/** A shell of the user in the folder of this brand or project. Agents don't see it. */
export function TerminalTab({ terminal }: { terminal: Terminal }) {
  const { id, folder, title, ended } = terminal;
  const place = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let leave: (() => void) | null = null;
    let left = false;
    loadScreen().then(
      ({ showIn }) => {
        if (!left && place.current) leave = showIn(id, place.current);
      },
      () => setFailed(true)
    );
    return () => {
      left = true;
      leave?.();
    };
  }, [id]);

  const ask = async () => {
    const { textOf } = await loadScreen();
    const text = textOf(id);
    suggestText(`This is from my terminal in ${folder}:\n\n\`\`\`\n${text}\n\`\`\`\n\n`);
  };

  return (
    <>
      <div className="b-panel-tools b-term-h">
        <span className="b-term-dir" title={folder}>
          <bdi>{folder}</bdi>
        </span>
        <span className="b-grow" />
        <Btn icon="chat" onClick={() => void ask()}>
          Ask about this
        </Btn>
        <IconBtn icon="x" label={`Close ${title}`} onClick={() => closeTerminal(id)} />
      </div>
      {(ended || failed) && (
        <p className="b-term-said" role="status">
          The terminal stopped right after it started. Close it and open a new one.
        </p>
      )}
      <div ref={place} className="b-term" role="group" aria-label={title} />
    </>
  );
}
