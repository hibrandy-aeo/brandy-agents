import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { cn } from '../../../utils';
import { MainPanelLayout } from '../../Layout/MainPanelLayout';
import type { MarketingAgent } from '../agents';
import { Btn, Face, Field, Icon, IconBtn, Spark } from '../ui';
import { useAgents } from '../useAgents';
import { refreshAutomations } from './automations';
import { inputKeysUsed } from './compile';
import { draftWorkflow, type WorkflowDraft } from './draft';
import { getWorkflow, newId, saveWorkflow } from './store';
import { CATEGORIES, type Workflow, type WorkflowInput, type WorkflowStep } from './types';
import { WorkflowStartDialog } from './WorkflowStartDialog';

const EXAMPLES = [
  'Every Friday, check my site for SEO problems, write a post about the best fix and draft an email to my list about it.',
  'Research three competitors, compare their pricing with ours, then write a one page battle card for sales.',
  'Take a customer story, write a case study, turn it into LinkedIn posts and a pitch for a trade magazine.',
];
const MAX_STEPS = 12;
const MAX_QUESTIONS = 8;
const SHORTEST_JOB = 12;
const SAVE_AFTER_MS = 700;

const EMPTY: WorkflowDraft = {
  name: '',
  description: '',
  category: 'Content',
  inputs: [],
  steps: [],
};

const emptyStep = (): WorkflowStep => ({
  id: newId('step'),
  title: '',
  agent: '',
  task: '',
  approve: false,
});

/** "Launch campaign" becomes "My launch campaign", and "SEO report" stays "My SEO report". */
const copyName = (name: string) =>
  `My ${name.replace(/^\p{Lu}(?=\p{Ll})/u, (letter) => letter.toLowerCase())}`.slice(0, 60);

const keyFromLabel = (label: string, taken: string[]) => {
  const base =
    label
      .toLowerCase()
      .replace(/^(your|the|my)\s+/, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'answer';
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
};

/** What is saved: only steps with a task, and a question for every answer a step uses. */
function finished(draft: WorkflowDraft, id: string): Workflow {
  const steps = draft.steps
    .filter((step) => step.task.trim())
    .map((step, index) => ({
      ...step,
      title: step.title.trim() || `Step ${index + 1}`,
      task: step.task.trim(),
    }));
  const known = draft.inputs.filter((input) => input.label.trim() && input.key);
  const forgotten = inputKeysUsed({ steps })
    .filter((key) => !known.some((input) => input.key === key))
    .map((key) => ({
      key,
      label: key.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase()),
    }));
  return {
    id,
    name: draft.name.trim() || 'Untitled workflow',
    description: draft.description.trim(),
    category: draft.category,
    inputs: [...known, ...forgotten],
    steps,
    builtIn: false,
  };
}

/** The task as people read it: "{{topic}}" shows as the question it stands for. */
const withLabels = (task: string, questions: WorkflowInput[]) =>
  task.split(/\{\{\s*([\w-]+)\s*\}\}/).map((part, index) =>
    index % 2 ? (
      <em key={index} className="b-token">
        {questions.find((question) => question.key === part)?.label || part.replace(/_/g, ' ')}
      </em>
    ) : (
      part
    )
  );

function Rung({
  step,
  number,
  last,
  open,
  agentNames,
  questions,
  dragging,
  onOpen,
  onPatch,
  onMove,
  onRemove,
  onDrag,
}: {
  step: WorkflowStep;
  number: number;
  last: boolean;
  open: boolean;
  agentNames: string[];
  questions: WorkflowInput[];
  dragging: boolean;
  onOpen: () => void;
  onPatch: (patch: Partial<WorkflowStep>) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
  onDrag: (dragging: boolean) => void;
}) {
  const task = useRef<HTMLTextAreaElement>(null);

  const insert = (key: string) => {
    const box = task.current!;
    const token = `{{${key}}}`;
    const at = box.selectionStart;
    onPatch({ task: `${step.task.slice(0, at)}${token}${step.task.slice(box.selectionEnd)}` });
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(at + token.length, at + token.length);
    });
  };

  return (
    <div className={cn('b-rung', dragging && 'b-dragging')}>
      <span
        className="b-grip"
        draggable
        title="Drag to move this step"
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', step.id);
          onDrag(true);
        }}
        onDragEnd={() => onDrag(false)}
      >
        <Icon name="grip" />
      </span>
      <Face agent={step.agent} />
      <div className="b-rung-in">
        <input
          className="b-input b-line"
          aria-label={`Name of step ${number}`}
          value={step.title}
          maxLength={80}
          placeholder="What this step does"
          onChange={(event) => onPatch({ title: event.target.value })}
        />
        <select
          className="b-input b-pickagent"
          aria-label={`Agent for step ${number}`}
          value={step.agent}
          onChange={(event) => onPatch({ agent: event.target.value })}
        >
          <option value="">Brandy</option>
          {agentNames.map((agent) => (
            <option key={agent}>{agent}</option>
          ))}
          {step.agent && !agentNames.includes(step.agent) && (
            <option value={step.agent}>{step.agent} (missing)</option>
          )}
        </select>
      </div>
      <button
        type="button"
        className="b-okbtn"
        aria-pressed={step.approve}
        onClick={() => onPatch({ approve: !step.approve })}
      >
        <Spark className="b-tiny" />
        {step.approve ? 'Stops for your OK' : 'Add a stop'}
      </button>
      <span className="b-rung-t">
        <IconBtn
          icon="down"
          className="b-flip"
          label={`Move step ${number} up`}
          disabled={number === 1}
          onClick={() => onMove(-1)}
        />
        <IconBtn
          icon="down"
          label={`Move step ${number} down`}
          disabled={last}
          onClick={() => onMove(1)}
        />
        <IconBtn icon="bin" label={`Remove step ${number}`} onClick={onRemove} />
      </span>
      {open ? (
        <div className="b-task">
          <textarea
            ref={task}
            rows={4}
            className="b-input b-area"
            aria-label={`What to do in step ${number}`}
            value={step.task}
            placeholder="Tell the agent exactly what to do and what to deliver."
            onChange={(event) => onPatch({ task: event.target.value })}
          />
          {questions.length > 0 && (
            <p className="b-links">
              <span className="b-dim b-small">Put in the answer to</span>
              {questions.map((question) => (
                <button key={question.key} type="button" onClick={() => insert(question.key)}>
                  {question.label || question.key}
                </button>
              ))}
            </p>
          )}
        </div>
      ) : (
        <button type="button" className="b-task b-task-line" onClick={onOpen}>
          {step.task ? withLabels(step.task, questions) : 'Say what to do in this step'}
        </button>
      )}
    </div>
  );
}

function Questions({
  inputs,
  used,
  onChange,
}: {
  inputs: WorkflowInput[];
  used: string[];
  onChange: (inputs: WorkflowInput[]) => void;
}) {
  const patch = (index: number, change: Partial<WorkflowInput>) =>
    onChange(inputs.map((input, i) => (i === index ? { ...input, ...change } : input)));

  const rename = (index: number, label: string) => {
    const { key } = inputs[index];
    const taken = inputs.filter((_, i) => i !== index).map((input) => input.key);
    // A key that a step already uses stays, so the step keeps working.
    patch(index, { label, key: used.includes(key) ? key : keyFromLabel(label, taken) });
  };

  return (
    <section>
      <h2 className="b-h2">What it asks before it starts</h2>
      <p className="b-dim">
        Your website or this week’s topic, for example. Steps can use the answers.
      </p>
      <ul className="b-questions">
        {inputs.map((input, index) => (
          <li key={index}>
            <input
              className="b-input"
              aria-label={`Question ${index + 1}`}
              value={input.label}
              maxLength={60}
              placeholder="Your website"
              onChange={(event) => rename(index, event.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={!!input.long}
                onChange={(event) => patch(index, { long: event.target.checked || undefined })}
              />
              Long answer
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!input.optional}
                onChange={(event) => patch(index, { optional: event.target.checked || undefined })}
              />
              Can be left empty
            </label>
            <IconBtn
              icon="bin"
              label={`Remove question ${index + 1}`}
              onClick={() => onChange(inputs.filter((_, i) => i !== index))}
            />
          </li>
        ))}
      </ul>
      {inputs.length < MAX_QUESTIONS && (
        <button
          type="button"
          className="b-add"
          onClick={() => onChange([...inputs, { key: '', label: '' }])}
        >
          <Icon name="plus" />
          Add a question
        </button>
      )}
    </section>
  );
}

/** Saves by itself a moment after every change, and once more when the page closes. */
function useAutosave(
  draft: WorkflowDraft,
  id: string,
  dirty: boolean,
  agents: MarketingAgent[]
): { saved: boolean; save: () => Promise<Workflow> } {
  const [saved, setSaved] = useState(true);
  const latest = useRef({ draft, id, dirty, agents, changed: false });
  latest.current = { ...latest.current, draft, id, dirty, agents };

  const save = async () => {
    const workflow = await saveWorkflow(finished(latest.current.draft, latest.current.id));
    latest.current.changed = true;
    return workflow;
  };
  const saveNow = useRef(save);
  saveNow.current = save;

  const canSave = dirty && draft.steps.some((step) => step.task.trim());
  useEffect(() => {
    if (!canSave) return;
    setSaved(false);
    const timer = window.setTimeout(() => {
      saveNow.current().then(
        () => setSaved(true),
        (e) => toastError({ title: 'Your changes were not saved', msg: errorMessage(e, '') })
      );
    }, SAVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [draft, canSave]);

  useEffect(
    () => () => {
      const now = latest.current;
      if (!now.dirty || !now.draft.steps.some((step) => step.task.trim())) return;
      void saveNow
        .current()
        .then(({ id }) => refreshAutomations((automation) => automation.workflowId === id))
        .catch((e) =>
          toastError({ title: 'Your changes were not saved', msg: errorMessage(e, 'Try again.') })
        );
    },
    []
  );

  return { saved, save };
}

function Builder() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const route = state as { id?: string; copyOf?: string; describe?: string } | null;
  const { agents } = useAgents();
  const agentNames = useMemo(() => agents.map((agent) => agent.name), [agents]);

  const [id] = useState(() => route?.id ?? newId('wf'));
  const [draft, setDraft] = useState<WorkflowDraft>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [describe, setDescribe] = useState(route?.describe ?? '');
  const [drafting, setDrafting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [replaced, setReplaced] = useState<WorkflowDraft | null>(null);
  const [openStep, setOpenStep] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ step: WorkflowStep; at: number } | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [testing, setTesting] = useState<Workflow | null>(null);
  const { saved, save } = useAutosave(draft, id, dirty, agents);

  const from = route?.id ?? route?.copyOf;
  useEffect(() => {
    if (!from) return;
    void getWorkflow(from).then((workflow) => {
      if (!workflow) return;
      const { name, description, category, inputs, steps } = workflow;
      setDraft({
        name: route?.copyOf ? copyName(name) : name,
        description,
        category,
        inputs,
        steps: steps.map((step) => ({ ...step, id: newId('step') })),
      });
    });
    // Loads the workflow once for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (patch: Partial<WorkflowDraft>) => {
    setDirty(true);
    setDraft((before) => ({ ...before, ...patch }));
  };
  const { steps, inputs } = draft;
  const patchStep = (stepId: string, patch: Partial<WorkflowStep>) =>
    change({ steps: steps.map((step) => (step.id === stepId ? { ...step, ...patch } : step)) });
  const moveStep = (from: number, to: number) => {
    const next = [...steps];
    const [step] = next.splice(from, 1);
    next.splice(to, 0, step);
    change({ steps: next });
  };
  const addStep = () => {
    const step = emptyStep();
    change({ steps: [...steps, step] });
    setOpenStep(step.id);
  };

  const makeDraft = async () => {
    setDrafting(true);
    setNote(null);
    try {
      const result = await draftWorkflow(describe, agentNames);
      setReplaced(steps.length > 0 ? draft : null);
      change({
        ...result.draft,
        steps: result.draft.steps.map((step) => ({ ...step, id: newId('step') })),
      });
      setNote(
        result.byModel
          ? 'Here is a first draft. Change anything you like.'
          : 'Your AI model could not draft this, so here is a simple start from your own words.'
      );
    } catch (e) {
      toastError({ title: 'The steps were not drafted', msg: errorMessage(e, 'Try again.') });
    }
    setDrafting(false);
  };

  const blank = steps.length === 0;
  const canRun = steps.some((step) => step.task.trim());

  return (
    <MainPanelLayout>
      <div className="b-page b-builder">
        <div className="b-head">
          <IconBtn icon="back" label="Back to workflows" onClick={() => navigate('/workflows')} />
          <input
            className="b-input b-title"
            aria-label="Workflow name"
            value={draft.name}
            maxLength={60}
            placeholder="Name your workflow"
            onChange={(event) => change({ name: event.target.value })}
          />
          {dirty && canRun && (
            <span className="b-dim b-small" role="status">
              {saved ? 'Saved' : 'Saving'}
            </span>
          )}
          <Btn disabled={!canRun} onClick={() => void save().then(setTesting)}>
            Try it
          </Btn>
          <Btn
            look="primary"
            disabled={!canRun}
            onClick={() => navigate('/workflows', { state: { open: id } })}
          >
            Done
          </Btn>
        </div>

        <section className="b-describe">
          <label htmlFor="b-describe">Describe the job and Brandy drafts the steps</label>
          <div>
            <textarea
              id="b-describe"
              rows={blank ? 3 : 2}
              className="b-input"
              value={describe}
              placeholder={EXAMPLES[0]}
              onChange={(event) => setDescribe(event.target.value)}
            />
            <Btn
              look="ink"
              disabled={describe.trim().length < SHORTEST_JOB || drafting}
              onClick={() => void makeDraft()}
            >
              {drafting ? 'Drafting' : blank ? 'Draft the steps' : 'Draft again'}
            </Btn>
          </div>
          {drafting && (
            <p className="b-live" role="status">
              Working out the steps
              <i className="b-run-dots" aria-hidden="true" />
            </p>
          )}
          {note && !drafting && (
            <p role="status">
              {note}{' '}
              {replaced && (
                <button
                  type="button"
                  className="b-link"
                  onClick={() => {
                    change(replaced);
                    setReplaced(null);
                    setNote(null);
                  }}
                >
                  Go back to the steps before
                </button>
              )}
            </p>
          )}
          {blank && !drafting && (
            <p className="b-links">
              <span className="b-dim b-small">For example</span>
              {EXAMPLES.map((example) => (
                <button key={example} type="button" onClick={() => setDescribe(example)}>
                  {example.split(',')[0]}
                </button>
              ))}
            </p>
          )}
        </section>

        <ol aria-label="Steps">
          {steps.map((step, index) => (
            <li
              key={step.id}
              onDragOver={(event) => {
                if (!dragged) return;
                event.preventDefault();
                const at = steps.findIndex((item) => item.id === dragged);
                if (at !== index) moveStep(at, index);
              }}
              onDrop={(event) => event.preventDefault()}
            >
              <Rung
                step={step}
                number={index + 1}
                last={index === steps.length - 1}
                open={openStep === step.id}
                agentNames={agentNames}
                questions={inputs.filter((input) => input.key)}
                dragging={dragged === step.id}
                onOpen={() => setOpenStep(step.id)}
                onPatch={(patch) => patchStep(step.id, patch)}
                onMove={(by) => moveStep(index, index + by)}
                onRemove={() => {
                  change({ steps: steps.filter((item) => item.id !== step.id) });
                  setRemoved({ step, at: index });
                }}
                onDrag={(dragging) => setDragged(dragging ? step.id : null)}
              />
            </li>
          ))}
        </ol>
        {removed && (
          <p className="b-undo" role="status">
            {removed.step.title || 'The step'} was removed.
            <button
              type="button"
              className="b-link"
              onClick={() => {
                const next = [...steps];
                next.splice(removed.at, 0, removed.step);
                change({ steps: next });
                setRemoved(null);
              }}
            >
              Put it back
            </button>
          </p>
        )}
        {steps.length < MAX_STEPS && (
          <button type="button" className="b-add" onClick={addStep}>
            <Icon name="plus" />
            {blank ? 'Or add the first step yourself' : 'Add a step'}
          </button>
        )}

        {!blank && (
          <div className="b-more-parts">
            <Questions
              inputs={inputs}
              used={inputKeysUsed({ steps })}
              onChange={(next) => change({ inputs: next })}
            />
            <section className="b-form">
              <h2 className="b-h2">How it looks in your list</h2>
              <Field label="What you get">
                <input
                  className="b-input"
                  value={draft.description}
                  maxLength={200}
                  placeholder="One sentence on the result."
                  onChange={(event) => change({ description: event.target.value })}
                />
              </Field>
              <Field label="Kind">
                <select
                  className="b-input"
                  value={draft.category}
                  onChange={(event) =>
                    change({ category: event.target.value as Workflow['category'] })
                  }
                >
                  {CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </Field>
            </section>
          </div>
        )}
      </div>
      {testing && <WorkflowStartDialog workflow={testing} onClose={() => setTesting(null)} />}
    </MainPanelLayout>
  );
}

export default function WorkflowBuilder() {
  const { key } = useLocation();
  return <Builder key={key} />;
}
