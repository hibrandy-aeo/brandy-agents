import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { greetingAt } from '../../../brandy/person';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import { agentLook, SET_UP, type MarketingAgent } from '../agents';
import { useDownloads } from '../models/downloads';
import { DownloadRow } from '../models/LocalModels';
import { Btn, Face, Icon, Logo, Trail } from '../ui';
import { useAutomations, useBrands, useRuns, useWorkflows } from '../workflows/store';
import type { Workflow } from '../workflows/types';
import { timeAgo } from '../workflows/text';
import { useYourName } from '../you';
import { useHere } from './here';
import { useMadeHere, type Made } from './made';
import { MadeFace } from './Preview';
import { useOpen } from './useOpen';

/** The ready-made workflows offered before the first message. */
const FEATURED = ['brief-article-posts', 'ai-visibility-sprint', 'social-week'];
const STARTERS = 3;

/** Shown until the first model is here, because nothing can start before that. */
function ModelOnItsWay() {
  const navigate = useNavigate();
  const downloads = useDownloads();
  const { currentModel } = useModelAndProvider();
  if (currentModel) return null;
  return (
    <section className="b-await">
      <h2 className="b-h2">
        {downloads.length > 0 ? 'Your model is on its way' : 'One thing first'}
      </h2>
      <ul className="b-autolist">
        {downloads.map((download) => (
          <DownloadRow
            key={download.id}
            download={download}
            onElsewhere={() => navigate('/settings?section=local')}
          />
        ))}
        {downloads.length === 0 && (
          <li>
            <div>
              <b>Choose an AI model</b>
              <p className="b-dim">
                A free one on this computer, your ChatGPT or Claude plan, or a service with your own
                key.
              </p>
            </div>
            <Btn look="primary" onClick={() => navigate('/settings?section=models')}>
              Choose
            </Btn>
          </li>
        )}
      </ul>
    </section>
  );
}

function FirstSteps() {
  const { current: brand } = useBrands();
  const runs = useRuns();
  const automations = useAutomations();
  const steps = [
    { label: 'Tell your agents about your brand', done: !!brand?.about, to: '/brand' },
    { label: 'Run a workflow', done: runs.length > 0, to: '/workflows' },
    { label: 'Put one on a schedule', done: automations.length > 0, to: '/automations' },
  ];
  if (steps.every((step) => step.done)) return null;
  return (
    <section>
      <h2 className="b-h2">First steps</h2>
      <ol className="b-first">
        {steps.map((step, index) => (
          <li key={step.to} className={step.done ? 'b-done' : undefined}>
            <span aria-hidden="true">
              {step.done ? <Icon name="check" className="b-s" /> : index + 1}
            </span>
            <Link to={step.to}>{step.label}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Workflows() {
  const navigate = useNavigate();
  const workflows = useWorkflows();
  const featured = FEATURED.map((id) => workflows.find((workflow) => workflow.id === id)).filter(
    (workflow): workflow is Workflow => !!workflow
  );
  return (
    <section>
      <h2 className="b-h2">
        Or run a workflow
        <Link to="/workflows" className="b-link">
          See all {workflows.length}
        </Link>
      </h2>
      <ul className="b-starts">
        {featured.map((workflow) => (
          <li key={workflow.id}>
            <button
              type="button"
              onClick={() => navigate('/workflows', { state: { open: workflow.id } })}
            >
              <span>{workflow.name}</span>
              <Trail steps={workflow.steps} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const startersOf = (agent: MarketingAgent | null, hasBrand: boolean) =>
  agentLook(agent)
    .starters.filter(({ label }) => !hasBrand || label !== SET_UP)
    .slice(0, STARTERS);

function Starters({
  agent,
  onPick,
}: {
  agent: MarketingAgent | null;
  onPick: (prompt: string) => void;
}) {
  const { current: brand } = useBrands();
  return (
    <ul className="b-starters">
      {startersOf(agent, !!brand).map((task) => (
        <li key={task.label}>
          <button type="button" onClick={() => onPick(task.prompt)}>
            <Icon name={task.icon} className="b-s" />
            {task.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The main chat before its first message: what to ask for, and what is still missing to begin. */
export function Welcome({ onPick }: { onPick: (prompt: string) => void }) {
  const { project } = useHere();
  return (
    <div className="b-greet">
      <header>
        <Logo />
        <h1 className="b-h1">{project ? project.name : 'What should we work on?'}</h1>
        <p className="b-dim">
          {project?.goal ||
            'Brandy answers here and hands bigger jobs to your agents. Each one works in a thread of its own.'}
        </p>
      </header>
      <ModelOnItsWay />
      <Starters agent={null} onPick={onPick} />
      <Workflows />
      {!project && <FirstSteps />}
    </div>
  );
}

const RECENT = 3;

function RecentArtifacts({ made }: { made: Made[] }) {
  const open = useOpen();
  return (
    <section className="b-lately">
      <h2>
        Recent artifacts
        <Link to="/library?show=artifacts" className="b-link">
          View all
        </Link>
      </h2>
      <ul className="b-shelfcards">
        {made.slice(0, RECENT).map((item) => (
          <li key={item.exhibit.id}>
            <button
              type="button"
              title={item.exhibit.title}
              onClick={() =>
                open(
                  made.map(({ exhibit }) => exhibit),
                  item.exhibit.id,
                  item.session
                )
              }
            >
              <MadeFace made={item} large />
              <span className="b-shelf-t">
                <b>{item.exhibit.title}</b>
                <small>{timeAgo(new Date(item.at).toISOString())}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A new chat: a greeting, the message box, and something to go on with. */
export function NewChat({
  agent,
  general,
  onPick,
  children,
}: {
  agent: MarketingAgent | null;
  /** It belongs to no brand, so nothing of one is offered. */
  general: boolean;
  onPick: (prompt: string) => void;
  /** The message box. */
  children: ReactNode;
}) {
  const name = useYourName();
  const made = useMadeHere();
  const greeting = greetingAt(new Date().getHours());
  return (
    <div className="b-newchat">
      <header>
        {agent ? <Face agent={agent.name} className="b-lg" /> : <Logo />}
        <h1 className="b-h1">
          {agent ? `What should ${agent.name} do?` : name ? `${greeting}, ${name}` : greeting}
        </h1>
      </header>
      <ModelOnItsWay />
      {children}
      {made.length > 0 && !agent && !general ? (
        <RecentArtifacts made={made} />
      ) : (
        <Starters agent={agent} onPick={onPick} />
      )}
    </div>
  );
}
