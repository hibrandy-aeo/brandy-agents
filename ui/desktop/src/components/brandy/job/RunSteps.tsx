import { useEffect, useRef } from 'react';
import { cn } from '../../../utils';
import { agentLabel } from '../workflows/compile';
import type { WorkflowRun } from '../workflows/types';
import { Face, Icon, Spark } from '../ui';

type StepLook = 'done' | 'wait' | 'now' | 'next';

const SPOKEN: Record<StepLook, string> = {
  done: 'done',
  wait: 'needs you',
  now: 'working',
  next: 'not started',
};

/** Where the workflow stands. A finished step opens its document. */
export function RunSteps({
  run,
  finished,
  busy,
  ready,
  onOpen,
}: {
  run: WorkflowRun;
  finished: number;
  busy: boolean;
  /** Which steps have a document to open. */
  ready: boolean[];
  onOpen: (step: number) => void;
}) {
  const currentStep = run.current;
  const currentRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    currentRow.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [currentStep]);

  const lookOf = (index: number): StepLook => {
    if (run.status === 'done') return 'done';
    if (index === run.current && !busy) {
      if (run.status === 'waiting' || run.status === 'stuck') return 'wait';
      if (run.status === 'stopped') return index < finished ? 'done' : 'next';
    }
    if (index === run.current) return 'now';
    return index < finished ? 'done' : 'next';
  };

  return (
    <div className="b-steps">
      <ol aria-label="Steps">
        {run.steps.map(({ title, agent }, index) => {
          const look = lookOf(index);
          const now = index === run.current && run.status !== 'done';
          const inside = (
            <>
              <Face agent={agent} className="b-sm" />
              <span>{title}</span>
              {look === 'done' && <Icon name="check" className="b-s" />}
              {look === 'wait' && <Spark className="b-tiny" />}
              {look === 'now' && <i className="b-run-dots" aria-hidden="true" />}
              <span className="b-sr">
                {agentLabel(agent)}, {SPOKEN[look]}
              </span>
            </>
          );
          return (
            <li
              key={index}
              ref={now ? currentRow : undefined}
              className={cn(`b-${look}`)}
              aria-current={now ? 'step' : undefined}
            >
              {ready[index] ? (
                <button type="button" title={title} onClick={() => onOpen(index)}>
                  {inside}
                </button>
              ) : (
                <span className="b-step-in" title={title}>
                  {inside}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
