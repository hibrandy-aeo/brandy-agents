import { useMemo, useRef, useState } from 'react';
import { toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Choice, Field, Problem, Sheet, Toggle } from '../ui';
import { useAgents } from '../useAgents';
import { createAutomation, cronToTiming, retimeAutomation, timingToCron } from './automations';
import { focusMissing, InputsForm, missingInputs } from './InputsForm';
import { rememberAnswers, useProfile, useWorkflows } from './store';
import { shortName } from './text';
import { TimingFields } from './TimingFields';
import type { Automation, AutomationTrigger, Workflow } from './types';

type Source = 'workflow' | 'task';

const NOTHING_TO_RUN = 'The workflow behind it was deleted, so only its name and time can change.';

/** Makes an automation, or changes the one it is given. */
export function AutomationDialog({
  workflow: fixedWorkflow,
  values: startValues,
  automation,
  onClose,
  onCreated,
}: {
  workflow?: Workflow;
  values?: Record<string, string>;
  automation?: Automation;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const workflows = useWorkflows();
  const profile = useProfile();
  const { agents } = useAgents();
  const box = useRef<HTMLFormElement>(null);

  const [source, setSource] = useState<Source>(automation?.task ? 'task' : 'workflow');
  const [workflowId, setWorkflowId] = useState(
    fixedWorkflow?.id ?? automation?.workflowId ?? workflows[0]?.id ?? ''
  );
  const workflow = fixedWorkflow ?? workflows.find((item) => item.id === workflowId);
  const [edited, setEdited] = useState<Record<string, string>>(
    startValues ?? automation?.inputs ?? {}
  );
  const values = useMemo(
    () =>
      Object.fromEntries(
        (workflow?.inputs ?? []).map(({ key }) => [key, edited[key] ?? profile[key] ?? ''])
      ),
    [workflow, profile, edited]
  );
  const [task, setTask] = useState(automation?.task ?? '');
  const [agentName, setAgentName] = useState(automation?.agent ?? '');
  const [name, setName] = useState(automation?.name ?? '');
  const [trigger, setTrigger] = useState<AutomationTrigger>(automation?.trigger ?? 'schedule');
  const [timing, setTiming] = useState(() =>
    cronToTiming(automation?.cron || fixedWorkflow?.suggestedCron)
  );
  const [readOnly, setReadOnly] = useState(automation?.readOnly ?? true);
  const [showMissing, setShowMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usesWorkflow = source === 'workflow';
  const orphan = !!automation && usesWorkflow && !workflow;
  const suggested = usesWorkflow ? (workflow?.name ?? '') : shortName(task);
  const shownName = (name || suggested).trim();
  const ready =
    orphan ||
    (usesWorkflow
      ? !!workflow && missingInputs(workflow.inputs, values).length === 0
      : !!task.trim());

  const save = async () => {
    setSaving(true);
    setError(null);
    const cron = timingToCron(timing);
    try {
      if (orphan) {
        await retimeAutomation(automation, { name: shownName || automation.name, cron });
      } else {
        await createAutomation(
          {
            name: shownName,
            trigger,
            cron,
            readOnly,
            workflow: usesWorkflow ? workflow : undefined,
            values: usesWorkflow ? values : {},
            task,
            agent: agents.find((item) => item.name === agentName) ?? null,
          },
          agents,
          automation
        );
        if (usesWorkflow) void rememberAnswers(values);
      }
      toastSuccess(
        automation
          ? { title: 'Schedule saved', msg: shownName }
          : { title: 'It is scheduled', msg: `${shownName} runs by itself from now on.` }
      );
      onCreated?.();
      onClose();
    } catch (e) {
      setError(errorMessage(e, 'The schedule was not saved. Try again.'));
      setSaving(false);
    }
  };

  const title = automation
    ? `Change ${automation.name}`
    : fixedWorkflow
      ? `Put ${fixedWorkflow.name} on a schedule`
      : 'New schedule';

  return (
    <Sheet label={title} size="wide" onClose={() => !saving && onClose()}>
      <h2 className="b-h2">{title}</h2>
      <p className="b-sheet-p">
        {usesWorkflow && workflow?.steps.some((step) => step.approve)
          ? 'It runs while the app is open. It does not stop for your OK, so check the result before you use it.'
          : 'It runs while the app is open and leaves the result for you to read.'}
      </p>
      <form
        ref={box}
        className="b-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) {
            void save();
            return;
          }
          setShowMissing(true);
          focusMissing(box.current);
        }}
      >
        {!fixedWorkflow && !automation && (
          <Choice
            label="What should run"
            value={source}
            onChange={setSource}
            options={[
              { value: 'workflow', label: 'A workflow' },
              { value: 'task', label: 'One job for an agent' },
            ]}
          />
        )}
        {!fixedWorkflow && !automation && usesWorkflow && (
          <Field label="Workflow">
            <select
              className="b-input"
              value={workflowId}
              onChange={(event) => setWorkflowId(event.target.value)}
            >
              {workflows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {!usesWorkflow && (
          <>
            <Field label="Job">
              <textarea
                rows={3}
                className="b-input b-area"
                value={task}
                aria-invalid={(showMissing && !task.trim()) || undefined}
                placeholder="Check example.com for broken links and tell me what changed that matters."
                onChange={(event) => setTask(event.target.value)}
              />
            </Field>
            <Field label="Who does it">
              <select
                className="b-input"
                value={agentName}
                onChange={(event) => setAgentName(event.target.value)}
              >
                <option value="">Brandy</option>
                {agents.map((item) => (
                  <option key={item.path}>{item.name}</option>
                ))}
              </select>
            </Field>
          </>
        )}
        {orphan && <p className="b-note">{NOTHING_TO_RUN}</p>}
        {usesWorkflow && workflow && (
          <InputsForm
            inputs={workflow.inputs}
            values={values}
            onChange={setEdited}
            showMissing={showMissing}
          />
        )}

        <section className="b-when">
          <h3>When</h3>
          {!orphan && (
            <Choice
              label="When"
              value={trigger}
              onChange={setTrigger}
              options={[
                { value: 'schedule', label: 'At a set time' },
                { value: 'app-open', label: 'When I open the app' },
              ]}
            />
          )}
          {trigger === 'schedule' ? (
            <TimingFields value={timing} onChange={setTiming} />
          ) : (
            <p className="b-note">Once a day, the first time the app opens.</p>
          )}
        </section>

        <Field label="Name">
          <input
            className="b-input"
            value={name}
            maxLength={60}
            placeholder={suggested || 'Monday report'}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        {!orphan && (
          <div className="b-safe">
            <div>
              <b>Read and write drafts only</b>
              <p>
                {readOnly
                  ? 'Agents can read pages and files you name. They cannot use your connections or change anything.'
                  : 'Every tool you turned on runs without asking, because nobody is there to answer. Your guardrails still hold.'}
              </p>
            </div>
            <Toggle label="Read and write drafts only" on={readOnly} onChange={setReadOnly} />
          </div>
        )}

        {error && <Problem>{error}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={onClose} disabled={saving}>
            Cancel
          </Btn>
          <Btn look="primary" type="submit" disabled={saving}>
            {saving ? 'Saving' : automation ? 'Save changes' : 'Turn it on'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
