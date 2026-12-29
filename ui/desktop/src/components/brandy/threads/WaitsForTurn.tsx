import type { ReactNode } from 'react';
import { Btn, Face } from '../ui';
import { useThreadNotes } from '../workflows/store';
import { isLeftOver } from './leftOver';
import { startThread } from './team';

/** A thread that has its task but not its turn. Everything else shows what it holds. */
export function WaitsForTurn({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const note = useThreadNotes()[sessionId];
  const { agent = '', task } = note ?? {};
  const leftOver = isLeftOver(note);
  if (!task) return children;
  return (
    <div className="b-hello b-queued">
      <Face agent={agent} className="b-lg" />
      <h1 className="b-h1">{leftOver ? 'Has not started yet' : 'Waits for its turn'}</h1>
      <p className="b-dim">
        {leftOver
          ? 'The app was closed before its turn came.'
          : 'Only a few agents work at a time. This one starts by itself when there is room.'}
      </p>
      <p className="b-turn">{task}</p>
      <Btn icon="play" onClick={() => void startThread(sessionId, task)}>
        Start it now
      </Btn>
    </div>
  );
}
