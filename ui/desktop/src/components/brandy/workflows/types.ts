import type { StopKind } from '../job/trouble';

export type WorkflowCategory =
  'Search' | 'Content' | 'Social and email' | 'Outreach and PR' | 'Research' | 'Reports';

export interface WorkflowInput {
  key: string;
  label: string;
  placeholder?: string;
  /** A longer box for lists and pasted text. */
  long?: boolean;
  optional?: boolean;
}

export interface WorkflowStep {
  id: string;
  title: string;
  /** Agent name. Empty means Brandy, the manager. */
  agent: string;
  /** What the agent should do. {{key}} is replaced by an input. */
  task: string;
  /** Stop after this step until the user says continue. */
  approve: boolean;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  category: WorkflowCategory;
  inputs: WorkflowInput[];
  steps: WorkflowStep[];
  builtIn: boolean;
  /** A sensible schedule to offer when the user automates it. */
  suggestedCron?: string;
  updatedAt?: string;
}

export type RunStatus = 'running' | 'waiting' | 'stuck' | 'done' | 'stopped';

export interface WorkflowRun {
  sessionId: string;
  workflowId: string;
  name: string;
  steps: Pick<WorkflowStep, 'title' | 'agent' | 'approve'>[];
  /** The message for each step, ready to send. */
  messages: string[];
  /** Index of the step that was sent last. */
  current: number;
  status: RunStatus;
  startedAt: string;
  finishedAt?: string;
  /** What the user filled in at the start. */
  values?: Record<string, string>;
  /** The folder with the results. */
  savedTo?: string;
}

export type AutomationTrigger = 'schedule' | 'app-open';

export interface Automation {
  /** Also the id of the schedule behind it. */
  id: string;
  name: string;
  /** The brand or project that was on screen when it was made. */
  brandId?: string;
  workflowId?: string;
  /** A single task for one agent, when no workflow is behind it. */
  task?: string;
  agent?: string;
  trigger: AutomationTrigger;
  cron: string;
  readOnly: boolean;
  inputs: Record<string, string>;
  createdAt: string;
  /** Results older than this count as read. */
  seenAt?: string;
  /** The results opened since then, by session. */
  seen?: string[];
  lastOpenRun?: string;
  /** The last run, when it ended without a result. */
  stopped?: { kind: StopKind; sessionId?: string };
  /** The run that never got as far as a chat, by the time it began. */
  neverStarted?: string;
  /** Turned off by the user. Only for ones that start with the app: the scheduler keeps those paused anyway. */
  off?: boolean;
}

export const CATEGORIES: WorkflowCategory[] = [
  'Search',
  'Content',
  'Social and email',
  'Outreach and PR',
  'Research',
  'Reports',
];
