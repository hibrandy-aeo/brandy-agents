import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BuiltIn } from '../../brandy/api';
import { toastError, toastSuccess } from '../../toasts';
import { errorMessage } from '../../utils/conversionUtils';
import { restoreAgents, type MarketingAgent } from './agents';
import { MoreMenu } from './menu';
import { AgentModel } from './models/AgentModel';
import { keepAgent, removeAgent } from './models/agentModels';
import { useRouteAsk } from './routeAsk';
import { AgentEditor, type AgentDraft } from './AgentEditor';
import { Btn, Confirm, Face, Logo, Page, Problem } from './ui';
import { useAgents } from './useAgents';
import { refreshForAgent } from './workflows/automations';
import { useKept } from './kept';

interface Editing {
  initial?: AgentDraft;
  /** Empty for a new one. */
  before?: MarketingAgent;
  nameLocked?: boolean;
}

const names = new Intl.ListFormat('en', { type: 'conjunction' });

export default function AgentsView() {
  const navigate = useNavigate();
  const { agents, loading, error, reload } = useAgents();
  const [builtIn, setBuiltIn] = useKept<BuiltIn[]>('built-in agents', []);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<MarketingAgent | null>(null);
  const [resetting, setResetting] = useState<MarketingAgent | null>(null);

  useRouteAsk<{ create?: boolean }>(({ create }) => create && setEditing({}));

  const check = useCallback(
    () => void window.electron.brandy.agents.builtIn().then(setBuiltIn),
    [setBuiltIn]
  );
  useEffect(check, [check, agents]);

  const missing = builtIn.filter(({ state }) => state === 'missing').map(({ name }) => name);
  const changed = (agent: MarketingAgent) =>
    builtIn.some(({ name, state }) => name === agent.name && state === 'changed');

  const attempt = async (work: Promise<unknown>, title: string) => {
    try {
      await work;
    } catch (e) {
      toastError({ title, msg: errorMessage(e, 'Try again.') });
    }
  };

  const restore = (which: string[]) =>
    attempt(
      restoreAgents(which).then(async () => {
        toastSuccess({ title: which.length > 1 ? 'Your agents are back' : `${which[0]} is back` });
        for (const name of which) await refreshForAgent(name);
      }),
      'Could not bring the agent back'
    );

  const giveJob = (agent?: MarketingAgent) =>
    navigate('/pair', { state: { agent: agent?.name ?? '' } });

  const actions = (agent: MarketingAgent) => [
    {
      icon: 'edit' as const,
      label: 'Edit',
      onSelect: () => setEditing({ initial: agent, before: agent, nameLocked: agent.builtIn }),
    },
    {
      icon: 'copy' as const,
      label: 'Make a copy',
      onSelect: () => setEditing({ initial: { ...agent, name: `${agent.name} copy` } }),
    },
    ...(changed(agent)
      ? [
          {
            icon: 'history' as const,
            label: 'Go back to the original',
            onSelect: () => setResetting(agent),
          },
        ]
      : []),
    { icon: 'bin' as const, label: 'Delete', onSelect: () => setDeleting(agent) },
  ];

  return (
    <Page
      title="Agents"
      description="Pick who does the job, or leave it to Brandy. Each agent can work with its own AI model."
      className="b-team"
      actions={
        <Btn icon="plus" onClick={() => setEditing({})}>
          New agent
        </Btn>
      }
    >
      <button type="button" className="b-lead-agent" onClick={() => giveJob()}>
        <Logo />
        <div>
          <h2 className="b-h2">Brandy</h2>
          <p>Leads the team. Knows your brand and hands each part of a job to the right agent.</p>
        </div>
        <span className="b-btn b-paper-btn">Give Brandy a job</span>
      </button>

      {error && <Problem onRetry={() => void reload()}>{error}</Problem>}
      {!loading && !error && (
        <ul className="b-people">
          {agents.map((agent) => (
            <li key={agent.path}>
              <button
                type="button"
                title={`Give ${agent.name} a job`}
                onClick={() => giveJob(agent)}
              >
                <Face agent={agent.name} className="b-lg" />
                <span>
                  <b>{agent.name}</b>
                  <span className="b-dim">{agent.description}</span>
                </span>
              </button>
              <AgentModel agent={agent.name} />
              <MoreMenu label={`More for ${agent.name}`} items={actions(agent)} />
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <p className="b-dim b-back-in">
          You deleted {names.format(missing)}.{' '}
          <button type="button" className="b-link" onClick={() => void restore(missing)}>
            Bring {missing.length > 1 ? 'them' : 'it'} back
          </button>
        </p>
      )}

      {editing && (
        <AgentEditor
          initial={editing.initial}
          isNew={!editing.before}
          nameLocked={editing.nameLocked}
          onSave={(draft) => keepAgent(draft, editing.before)}
          onClose={() => setEditing(null)}
        />
      )}
      {resetting && (
        <Confirm
          title={`Go back to the original ${resetting.name}?`}
          text="Your changes to how this agent works are replaced by the version that came with the app."
          action="Go back to the original"
          dismiss="Keep mine"
          onClose={() => setResetting(null)}
          onConfirm={() => {
            void restore([resetting.name]);
            setResetting(null);
          }}
        />
      )}
      {deleting && (
        <Confirm
          title={`Delete ${deleting.name}?`}
          text={
            deleting.builtIn
              ? 'Threads it worked in stay. You can bring it back from this page later.'
              : 'This agent is gone for good. Threads it worked in stay.'
          }
          action="Delete agent"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void attempt(removeAgent(deleting), 'Could not delete the agent');
            setDeleting(null);
          }}
        />
      )}
    </Page>
  );
}
