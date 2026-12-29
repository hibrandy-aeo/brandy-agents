import { useRef } from 'react';
import { Btn, Sheet } from '../ui';
import { focusMissing, InputsForm } from './InputsForm';
import type { Workflow } from './types';
import { useStartForm } from './useStartForm';
import { useStartWorkflow } from './useStartWorkflow';

/** The questions of a workflow, asked just before a run. */
export function WorkflowStartDialog({
  workflow,
  onClose,
}: {
  workflow: Workflow;
  onClose: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const { values, change, complete, showMissing, setShowMissing } = useStartForm(workflow);
  const { start, starting } = useStartWorkflow();

  return (
    <Sheet label={`Run ${workflow.name}`} onClose={() => !starting && onClose()}>
      <h2 className="b-h2">Run {workflow.name}</h2>
      <p className="b-sheet-p">
        {workflow.inputs.length > 0
          ? 'Your answers are remembered for next time.'
          : 'It needs nothing from you to start.'}
      </p>
      <form
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          if (complete) {
            void start(workflow, values).then((started) => started && onClose());
            return;
          }
          setShowMissing(true);
          focusMissing(form.current);
        }}
      >
        <InputsForm
          inputs={workflow.inputs}
          values={values}
          onChange={change}
          showMissing={showMissing}
        />
        <div className="b-act b-end">
          <Btn onClick={onClose} disabled={starting}>
            Not now
          </Btn>
          <Btn look="primary" icon="play" type="submit" disabled={starting}>
            {starting ? 'Starting' : 'Run now'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
