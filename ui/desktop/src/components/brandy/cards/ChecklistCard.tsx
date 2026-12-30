import { cn } from '../../../utils';
import { Icon } from '../ui';
import type { Checklist } from './cards';

const STATE = { done: 'Done', now: 'Now', next: 'Not started' } as const;

/** The steps of the work, ticked off while the agent goes through them. */
export function ChecklistCard({
  checklist: { steps, done: told },
  live,
  finished,
}: {
  checklist: Checklist;
  live: boolean;
  /** Agents answer without saying that the last steps are done too. */
  finished: boolean;
}) {
  const done = finished ? steps.length : told;
  return (
    <ol className="b-checklist" aria-label="Steps">
      {steps.map((step, index) => {
        const state = index < done ? 'done' : index === done && live ? 'now' : 'next';
        return (
          <li key={`${index}-${step}`} className={`b-step-${state}`}>
            <i className={cn('b-tick', state === 'now' && 'b-turning')} aria-hidden="true">
              {state === 'done' && <Icon name="check" />}
            </i>
            <span>{step}</span>
            <span className="sr-only">{STATE[state]}</span>
          </li>
        );
      })}
    </ol>
  );
}
