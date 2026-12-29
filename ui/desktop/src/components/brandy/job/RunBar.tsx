import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Btn } from '../ui';
import { AutomationDialog } from '../workflows/AutomationDialog';
import { agentLabel } from '../workflows/compile';
import { useWorkflows } from '../workflows/store';
import type { RunControl } from './useRunControl';

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What the workflow needs from the user now, under the document it is about. */
export function RunBar({
  control,
  reading,
  onChange,
}: {
  control: RunControl;
  /** The document of the current step is the one on the page. */
  reading: boolean;
  onChange: () => void;
}) {
  const { run, busy, goOn, retry, skip, resume, halt } = control;
  const navigate = useNavigate();
  const workflow = useWorkflows().find((item) => item.id === run.workflowId);
  const [scheduling, setScheduling] = useState(false);

  const step = run.steps[run.current];
  const next = run.steps[run.current + 1];

  if (busy) return null;

  if (run.status === 'waiting' && next) {
    return (
      <div className="b-need" role="region" aria-label="Needs your OK">
        <p>
          <b>{reading ? 'Happy with this?' : `“${step.title}” needs your OK.`}</b> Next,{' '}
          {next.agent || 'Brandy'} will {lower(next.title)}.
        </p>
        <Btn className="b-on-need" onClick={halt}>
          Stop here
        </Btn>
        <Btn className="b-on-need" onClick={onChange}>
          Ask for changes
        </Btn>
        <Btn look="ink" onClick={goOn}>
          Approve and go on
        </Btn>
      </div>
    );
  }

  if (run.status === 'stuck') {
    return (
      <div className="b-need" role="alert">
        <p>
          <b>{agentLabel(step.agent)} did not finish this step.</b> The conversation shows what went
          wrong. Nothing before it is lost.
        </p>
        {next && (
          <Btn className="b-on-need" onClick={skip}>
            Skip this step
          </Btn>
        )}
        <Btn look="ink" onClick={retry}>
          Try again
        </Btn>
      </div>
    );
  }

  if (run.status === 'stopped') {
    return (
      <div className="b-fin">
        <p>
          <b>
            Stopped at step {run.current + 1} of {run.steps.length}.
          </b>{' '}
          Go on whenever you like.
        </p>
        <Btn look="primary" icon="play" onClick={resume}>
          Go on
        </Btn>
      </div>
    );
  }

  if (run.status !== 'done') return null;
  return (
    <div className="b-fin">
      <p>
        <b>{run.steps.length === 1 ? 'It is done.' : `All ${run.steps.length} steps are done.`}</b>{' '}
        {run.savedTo
          ? 'Every result is saved in your files.'
          : 'Pick a step above to read its result.'}
      </p>
      {run.savedTo && (
        <Btn icon="folder" onClick={() => void window.electron.brandy.files.reveal(run.savedTo!)}>
          Open the folder
        </Btn>
      )}
      {workflow && (
        <Btn look="primary" icon="automations" onClick={() => setScheduling(true)}>
          Run it every week
        </Btn>
      )}
      {scheduling && workflow && (
        <AutomationDialog
          workflow={workflow}
          values={run.values}
          onClose={() => setScheduling(false)}
          onCreated={() => navigate('/automations')}
        />
      )}
    </div>
  );
}
