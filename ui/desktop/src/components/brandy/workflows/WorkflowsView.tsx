import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toastError, toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { MainPanelLayout } from '../../Layout/MainPanelLayout';
import { MoreMenu } from '../menu';
import { useRouteAsk } from '../routeAsk';
import { BackToList, Btn, Confirm, Icon, IconBtn, Tabs, Trail } from '../ui';
import { useAgents } from '../useAgents';
import { offerBonus, useMember } from '../bonus/bonus';
import { hasPack, IN_THE_PACK } from '../bonus/pack';
import { AutomationDialog } from './AutomationDialog';
import { parseWorkflow } from './compile';
import { exportableWorkflow } from './files';
import { focusMissing, InputsForm } from './InputsForm';
import { Ladder } from './Ladder';
import { deleteWorkflow, newId, saveWorkflow, useWorkflows } from './store';
import { CATEGORIES, type Workflow } from './types';
import { useStartForm } from './useStartForm';
import { useStartWorkflow } from './useStartWorkflow';

type Kind = 'All' | 'Yours' | (typeof CATEGORIES)[number];
/** From this many on, a search field earns its place. */
const SEARCHABLE = 8;

const matches = (workflow: Workflow, words: string) =>
  `${workflow.name} ${workflow.description} ${workflow.steps
    .map((step) => `${step.title} ${step.agent}`)
    .join(' ')}`
    .toLowerCase()
    .includes(words);

function Detail({
  workflow,
  onBack,
  onDelete,
}: {
  workflow: Workflow;
  onBack: () => void;
  onDelete: () => void;
}) {
  const navigate = useNavigate();
  const form = useRef<HTMLFormElement>(null);
  const { values, change, complete, showMissing, setShowMissing } = useStartForm(workflow);
  const { start, starting } = useStartWorkflow();
  const [scheduling, setScheduling] = useState(false);

  const run = () => {
    if (complete) {
      void start(workflow, values);
      return;
    }
    setShowMissing(true);
    focusMissing(form.current);
  };

  const exportFile = async () => {
    try {
      const path = await window.electron.exportWorkflow(
        workflow.name,
        exportableWorkflow(workflow)
      );
      if (path) toastSuccess({ title: 'Workflow saved as a file', msg: path });
    } catch (e) {
      toastError({ title: 'The file was not saved', msg: errorMessage(e, 'Try again.') });
    }
  };

  return (
    <section className="b-detail" aria-label={workflow.name}>
      <div className="b-detail-in">
        <BackToList label="All workflows" onClick={onBack} />
        <h2 className="b-big">{workflow.name}</h2>
        <p className="b-lead">{workflow.description || 'No description yet.'}</p>
        <Ladder steps={workflow.steps} />
        <form
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            run();
          }}
        >
          <InputsForm
            inputs={workflow.inputs}
            values={values}
            onChange={change}
            showMissing={showMissing}
          />
          <button type="submit" className="b-sr" tabIndex={-1} aria-hidden="true" />
        </form>
      </div>
      <footer className="b-act">
        {workflow.builtIn ? (
          <Btn onClick={() => navigate('/workflows/edit', { state: { copyOf: workflow.id } })}>
            Make it yours
          </Btn>
        ) : (
          <Btn onClick={() => navigate('/workflows/edit', { state: { id: workflow.id } })}>
            Edit
          </Btn>
        )}
        <Btn onClick={() => setScheduling(true)}>Put on a schedule</Btn>
        <MoreMenu
          label={`More for ${workflow.name}`}
          items={[
            ...(workflow.builtIn
              ? []
              : [
                  {
                    icon: 'copy' as const,
                    label: 'Make a copy',
                    onSelect: () => navigate('/workflows/edit', { state: { copyOf: workflow.id } }),
                  },
                ]),
            { icon: 'download', label: 'Save as a file', onSelect: () => void exportFile() },
            ...(workflow.builtIn
              ? []
              : [{ icon: 'bin' as const, label: 'Delete', onSelect: onDelete }]),
          ]}
        />
        <span className="b-grow" />
        <Btn look="primary" icon="play" disabled={starting} onClick={run}>
          {starting ? 'Starting' : 'Run now'}
        </Btn>
      </footer>
      {scheduling && (
        <AutomationDialog
          workflow={workflow}
          values={values}
          onClose={() => setScheduling(false)}
          onCreated={() => navigate('/automations')}
        />
      )}
    </section>
  );
}

export default function WorkflowsView() {
  const navigate = useNavigate();
  const all = useWorkflows();
  const { agents } = useAgents();
  const member = useMember();
  const [kind, setKind] = useState<Kind>('All');
  const [query, setQuery] = useState('');
  const [picked, pick] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Workflow | null>(null);

  const reveal = (id: string) => {
    setKind('All');
    setQuery('');
    pick(id);
  };
  useRouteAsk<{ open?: string }>((ask) => ask.open && reveal(ask.open));

  const workflows = useMemo(
    () => [...all.filter((item) => !item.builtIn), ...all.filter((item) => item.builtIn)],
    [all]
  );
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return workflows.filter(
      (item) =>
        (kind === 'All' || (kind === 'Yours' ? !item.builtIn : item.category === kind)) &&
        (!words || matches(item, words))
    );
  }, [workflows, kind, query]);
  const open = shown.find((item) => item.id === picked) ?? shown[0];
  const hasOwn = workflows.some((item) => !item.builtIn);
  const kinds: Kind[] = ['All', ...(hasOwn ? (['Yours'] as Kind[]) : []), ...CATEGORIES];

  const importFile = async () => {
    try {
      const text = await window.electron.importWorkflow();
      if (!text) return;
      const parsed = parseWorkflow(
        JSON.parse(text),
        agents.map((agent) => agent.name)
      );
      const taken = workflows.some(({ name }) => name === parsed.name);
      const name = taken ? `${parsed.name} (copy)` : parsed.name;
      const saved = await saveWorkflow({ ...parsed, name, id: newId('wf'), builtIn: false });
      reveal(saved.id);
      toastSuccess({ title: 'Workflow added', msg: saved.name });
    } catch (e) {
      toastError({
        title: 'This file could not be opened',
        msg:
          e instanceof SyntaxError
            ? 'It is not a workflow file.'
            : errorMessage(e, 'It is not a workflow file.'),
      });
    }
  };

  return (
    <MainPanelLayout>
      <div className={`b-page b-split ${picked ? 'b-picked' : ''}`}>
        <section className="b-list" aria-label="Your workflows">
          <div className="b-head">
            <h1 className="b-h1">Workflows</h1>
            <span className="b-grow" />
            <IconBtn icon="folder" label="Open a workflow file" onClick={() => void importFile()} />
            <Btn icon="plus" onClick={() => navigate('/workflows/edit')}>
              New
            </Btn>
          </div>
          {workflows.length >= SEARCHABLE && (
            <label className="b-searchbox">
              <Icon name="search" />
              <span className="b-sr">Search workflows</span>
              <input
                type="search"
                value={query}
                placeholder="Search by job or agent"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
          <Tabs
            label="Kind of workflow"
            value={kind}
            options={kinds.map((value) => ({ value, label: value }))}
            onChange={setKind}
          />
          <ul className="b-rows">
            {shown.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={item.id === open?.id || undefined}
                  onClick={() => pick(item.id)}
                >
                  <b>{item.name}</b>
                  <span className="b-dim">{item.description || 'No description yet.'}</span>
                  <Trail steps={item.steps} />
                </button>
              </li>
            ))}
          </ul>
          {member === '' && !hasPack(all) && (
            <p className="b-note">
              Want more? The bonus pack has {IN_THE_PACK}.{' '}
              <button type="button" className="b-link" onClick={offerBonus}>
                Get it for your email
              </button>
            </p>
          )}
        </section>
        {open ? (
          <Detail
            key={open.id}
            workflow={open}
            onBack={() => pick(null)}
            onDelete={() => setDeleting(open)}
          />
        ) : (
          <section className="b-detail">
            <div className="b-empty">
              <p>No workflow does that yet.</p>
              <Btn
                look="primary"
                icon="plus"
                onClick={() => navigate('/workflows/edit', { state: { describe: query } })}
              >
                Make one
              </Btn>
            </div>
          </section>
        )}
      </div>

      {deleting && (
        <Confirm
          title={`Delete ${deleting.name}?`}
          text="It is removed from this computer. Schedules made from it keep running until you delete them."
          action="Delete workflow"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void deleteWorkflow(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </MainPanelLayout>
  );
}
