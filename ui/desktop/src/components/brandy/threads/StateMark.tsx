import { cn } from '../../../utils';
import type { ThreadGroup } from './useThreads';

export const STATES: Record<ThreadGroup, string> = {
  working: 'Working',
  waiting: 'Waiting on you',
  review: 'Ready for review',
  idle: 'Idle',
  resolved: 'Resolved',
};

const SHAPES: Record<ThreadGroup, React.ReactNode> = {
  working: (
    <>
      <circle cx="8" cy="8" r="6" className="b-state-track" />
      <path d="M8 2a6 6 0 0 1 6 6" />
    </>
  ),
  waiting: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5a3 3 0 0 1 0 6z" className="b-state-fill" />
    </>
  ),
  review: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.6 8.2 1.7 1.7 3.2-3.5" />
    </>
  ),
  idle: <circle cx="8" cy="8" r="6" />,
  resolved: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M5.7 8h4.6" />
    </>
  ),
};

/** What a thread is up to, as a sign with its own shape and color. */
export function StateMark({ state, className }: { state: ThreadGroup; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      role="img"
      aria-label={STATES[state]}
      className={cn('b-state', `b-state-${state}`, className)}
    >
      <title>{STATES[state]}</title>
      {SHAPES[state]}
    </svg>
  );
}
