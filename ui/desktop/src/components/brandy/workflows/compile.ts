import { plain } from '../../../brandy/brandText';
import type { Recipe } from '../../../recipe';
import type { MarketingAgent } from '../agents';
import { SAFE_EXTENSIONS } from '../safeTools';
import type { Workflow, WorkflowRun, WorkflowStep } from './types';

/** How a step message starts. The chat shows such messages as a compact step card. */
export const STEP_MARK = 'Workflow step';
const STEP_HEAD = /^Workflow step (\d+) of (\d+): (.*)\nAgent: (.*)\n\n/;
const NOTES_MARK = '\n\n--- How this agent works ---\n';

export function fillTask(task: string, values: Record<string, string>): string {
  return task.replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (_, key: string) => {
    const value = values[key]?.trim();
    return value ? value : 'not given';
  });
}

export function inputKeysUsed(workflow: Pick<Workflow, 'steps'>): string[] {
  const keys = new Set<string>();
  for (const step of workflow.steps) {
    for (const match of step.task.matchAll(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g)) keys.add(match[1]);
  }
  return [...keys];
}

export const agentLabel = (agent: string) => agent || 'Brandy';

function stepMessage(
  step: WorkflowStep,
  index: number,
  total: number,
  values: Record<string, string>,
  notes: string | undefined
): string {
  const head = `${STEP_MARK} ${index + 1} of ${total}: ${step.title}\nAgent: ${agentLabel(step.agent)}\n\n`;
  return `${head}${fillTask(step.task, values)}${notes ? `${NOTES_MARK}${notes}` : ''}`;
}

/** The agent's own instructions travel with its first step only, to save words. */
export function buildStepMessages(
  workflow: Workflow,
  values: Record<string, string>,
  agents: MarketingAgent[]
): string[] {
  const told = new Set<string>();
  return workflow.steps.map((step, index) => {
    const agent = agents.find((item) => item.name === step.agent);
    const notes = agent && !told.has(agent.name) ? agent.instructions.trim() : undefined;
    if (agent) told.add(agent.name);
    return stepMessage(step, index, workflow.steps.length, values, notes);
  });
}

export interface ParsedStep {
  number: number;
  total: number;
  title: string;
  agent: string;
  task: string;
  notes?: string;
}

export function parseStepMessage(text: string): ParsedStep | null {
  const match = STEP_HEAD.exec(text);
  if (!match) return null;
  const [body, notes] = text.slice(match[0].length).split(NOTES_MARK);
  return {
    number: Number(match[1]),
    total: Number(match[2]),
    title: match[3],
    agent: match[4],
    task: body.trim(),
    notes: notes?.trim(),
  };
}

const RULES = [
  'The steps arrive one at a time. Do only the step you are given, as the agent it names, and build on the results of the earlier steps.',
  'End every step with its finished result, not with a question about going on. The app sends the next step.',
  'If a step cannot be done because something is missing, say exactly what is missing in one line and do what you can.',
  'Everything you make is a draft. Never send, publish, post, reply, buy or delete anything.',
].join('\n');

export function runRecipe(
  workflow: Workflow
): Pick<Recipe, 'version' | 'title' | 'description' | 'instructions'> {
  return {
    version: '1.0.0',
    title: workflow.name,
    description: workflow.description,
    instructions: `You are running the workflow "${workflow.name}" with ${workflow.steps.length} steps.\n\n${RULES}`,
  };
}

export function newRun(
  sessionId: string,
  workflow: Workflow,
  messages: string[],
  values: Record<string, string> = {}
): WorkflowRun {
  return {
    sessionId,
    workflowId: workflow.id,
    name: workflow.name,
    steps: workflow.steps.map(({ title, agent, approve }) => ({ title, agent, approve })),
    messages,
    values,
    current: 0,
    status: 'running',
    startedAt: new Date().toISOString(),
  };
}

const UNATTENDED =
  'This runs as an automation and nobody is watching. Finish every step without asking questions. Everything you make is a draft: never send, publish, post, reply, buy or delete anything. Put the full result in your last message, with one heading per step.';

const WHOLE_RUN = ' from the first step to the last, in order.';

export interface ParsedWholeRun {
  name: string;
  steps: Pick<ParsedStep, 'title' | 'agent' | 'task'>[];
}

/** The message an automation starts with, taken apart again so that the job can show it well. */
export function parseWholeRun(text: string): ParsedWholeRun | null {
  const [head, ...parts] = text.split(/\n\n(?=Step \d+: .* \(as .+\)\n)/);
  const name = /^Run the workflow "(.+)" from the first step to the last, in order\.$/.exec(
    head
  )?.[1];
  if (!name) return null;
  return {
    name,
    steps: parts.map((part) => {
      const [, title, agent, task] = /^Step \d+: (.*) \(as (.+)\)\n([^]*)$/.exec(part)!;
      return { title, agent, task: task.trim() };
    }),
  };
}

/** One recipe that runs the whole workflow in a single go, for the scheduler. */
export function automationRecipe(
  workflow: Workflow,
  values: Record<string, string>,
  agents: MarketingAgent[],
  readOnly: boolean,
  brand?: string
): Recipe {
  const used = [...new Set(workflow.steps.map((step) => step.agent).filter(Boolean))];
  const notes = used
    .map((name) => agents.find((agent) => agent.name === name))
    .filter((agent): agent is MarketingAgent => !!agent)
    .map((agent) => `## ${agent.name}\n${agent.instructions.trim()}`)
    .join('\n\n');
  const steps = workflow.steps
    .map(
      (step, index) =>
        `Step ${index + 1}: ${step.title} (as ${agentLabel(step.agent)})\n${fillTask(step.task, values)}`
    )
    .join('\n\n');
  return {
    version: '1.0.0',
    title: workflow.name,
    description: workflow.description,
    instructions: plain(
      [UNATTENDED, brand, notes && `# How each agent works\n\n${notes}`]
        .filter(Boolean)
        .join('\n\n')
    ),
    prompt: plain(`Run the workflow "${workflow.name}"${WHOLE_RUN}\n\n${steps}`),
    ...(readOnly && { extensions: SAFE_EXTENSIONS }),
  } as Recipe;
}

const clean = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** Checks a workflow that came from a file or from the model, and tidies it. */
export function parseWorkflow(
  raw: unknown,
  agentNames: string[]
): Omit<Workflow, 'id' | 'builtIn'> {
  if (!raw || typeof raw !== 'object') throw new Error('This is not a workflow.');
  const data = raw as Record<string, unknown>;
  const steps = (Array.isArray(data.steps) ? data.steps : [])
    .slice(0, 12)
    .map((item, index): WorkflowStep | null => {
      const step = (item ?? {}) as Record<string, unknown>;
      const task = clean(step.task, 4000);
      if (!task) return null;
      const wanted = clean(step.agent, 80).toLowerCase();
      const agent = agentNames.find((name) => name.toLowerCase() === wanted) ?? '';
      return {
        id: `step-${index + 1}-${Math.random().toString(36).slice(2, 7)}`,
        title: clean(step.title, 80) || `Step ${index + 1}`,
        agent,
        task,
        approve: step.approve === true,
      };
    })
    .filter((step): step is WorkflowStep => !!step);
  if (steps.length === 0) throw new Error('The workflow has no steps.');
  const used = new Set(inputKeysUsed({ steps }));
  const inputs = (Array.isArray(data.inputs) ? data.inputs : [])
    .map((item) => {
      const input = (item ?? {}) as Record<string, unknown>;
      return {
        key: clean(input.key, 40).replace(/[^a-zA-Z0-9_-]/g, ''),
        label: clean(input.label, 60),
        placeholder: clean(input.placeholder, 120) || undefined,
        long: input.long === true || undefined,
        optional: input.optional === true || undefined,
      };
    })
    .filter((input) => input.key && used.has(input.key))
    .map((input) => ({ ...input, label: input.label || input.key }));
  for (const key of used) {
    if (!inputs.some((input) => input.key === key)) {
      inputs.push({
        key,
        label: key.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        placeholder: undefined,
        long: undefined,
        optional: undefined,
      });
    }
  }
  const categories = [
    'Search',
    'Content',
    'Social and email',
    'Outreach and PR',
    'Research',
    'Reports',
  ];
  const category = categories.includes(clean(data.category, 40))
    ? clean(data.category, 40)
    : 'Content';
  return {
    name: clean(data.name, 60) || 'My workflow',
    description: clean(data.description, 200),
    category: category as Workflow['category'],
    inputs,
    steps,
  };
}
