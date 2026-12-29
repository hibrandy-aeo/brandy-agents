import { Face, Spark } from '../ui';
import { agentLabel } from './compile';
import type { WorkflowStep } from './types';

/** The steps of a workflow in order, with who does them and where it stops. */
export function Ladder({ steps }: { steps: Pick<WorkflowStep, 'title' | 'agent' | 'approve'>[] }) {
  return (
    <ol className="b-ladder">
      {steps.map((step, index) => (
        <li key={index}>
          <Face agent={step.agent} className="b-sm" />
          <div>
            <b>{step.title}</b>
            <small>{agentLabel(step.agent)}</small>
          </div>
          {step.approve && (
            <span className="b-ok">
              <Spark className="b-tiny" />
              Your OK
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
