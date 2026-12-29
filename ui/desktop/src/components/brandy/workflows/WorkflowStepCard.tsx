import { useState, type ReactNode } from 'react';
import { Face, Icon } from '../ui';
import type { ParsedStep, ParsedWholeRun } from './compile';

function Card({
  agent = '',
  title,
  line,
  children,
}: {
  agent?: string;
  title: string;
  line: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="b-stepcard">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Face agent={agent === 'Brandy' ? '' : agent} className="b-sm" />
        <span>
          <b>{title}</b>
          <small>{line}</small>
        </span>
        <Icon name="down" className="b-s" />
      </button>
      {open && children}
    </div>
  );
}

/** A workflow step as it appears in the job, in place of the long message the agent got. */
export const WorkflowStepCard = ({ step }: { step: ParsedStep }) => (
  <Card
    agent={step.agent}
    title={step.agent}
    line={`Step ${step.number} of ${step.total}: ${step.title}`}
  >
    <p>{step.task}</p>
  </Card>
);

/** The same for an automation, which gets all its steps at once. */
export const WholeRunCard = ({ run }: { run: ParsedWholeRun }) => (
  <Card title={run.name} line={`Ran by itself, ${run.steps.length} steps in one go`}>
    {run.steps.map(({ title, agent, task }, index) => (
      <p key={index}>
        <b>
          {index + 1}. {title}
        </b>
        <small>{agent}</small>
        {task}
      </p>
    ))}
  </Card>
);
