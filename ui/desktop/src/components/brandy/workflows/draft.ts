import { askForJson } from '../askOnce';
import { parseWorkflow } from './compile';
import { BUILT_IN_WORKFLOWS } from './library';
import type { Workflow } from './types';

export type WorkflowDraft = Omit<Workflow, 'id' | 'builtIn'>;

function draftPrompt(description: string, agentNames: string[]): string {
  return `Design a marketing workflow for this job:

"""
${description.trim().slice(0, 2000)}
"""

Agents you can give a step to: ${agentNames.join(', ')}. Use "" for the manager, who plans, combines and checks.

Rules:
- 3 to 7 steps, each one clear job for one agent, in the order they must happen.
- Each task tells the agent exactly what to do and what to deliver, in two or three sentences.
- Anything the user must tell us at the start becomes an input. Use it in a task as {{key}}.
- Set "approve" to true on a step whose result the user should check before more work builds on it.
- Everything is a draft. No step may post, send, publish or buy.
- Plain words. No hype.

Reply with JSON only, in exactly this shape:
{"name":"up to 5 words","description":"one sentence on what the user gets","category":"Search | Content | Social and email | Outreach and PR | Research | Reports","inputs":[{"key":"website","label":"Your website","placeholder":"example.com","long":false,"optional":false}],"steps":[{"title":"up to 5 words","agent":"SEO Specialist","task":"...","approve":false}]}`;
}

const AGENT_WORDS: [string, RegExp][] = [
  ['AI Search Specialist', /\b(ai search|ai assistants?|chatgpt|gemini|perplexity|llm|aeo|geo)\b/i],
  [
    'SEO Specialist',
    /\b(seo|google|search console|ranking|rank|crawl|keywords?|backlinks?|meta|titles?)\b/i,
  ],
  ['Email Marketer', /\b(e-?mails?|newsletters?|subject lines?|welcome series)\b/i],
  [
    'Social and Engagement',
    /\b(posts?|social|linkedin|twitter|tweets?|x\b|threads?|comments?|replies)\b/i,
  ],
  ['Outreach Rep', /\b(outreach|cold|prospects?|leads?|companies to contact)\b/i],
  ['PR Agent', /\b(press|journalists?|pr\b|pitch|media|release)\b/i],
  ['Review Manager', /\b(reviews?|ratings?|testimonials?)\b/i],
  ['Ads Manager', /\b(ads?|adwords|spend|campaign links?|utm)\b/i],
  ['Market Researcher', /\b(research|competitors?|compare|market|audience|survey)\b/i],
  ['Content Writer', /\b(write|article|blog|landing page|copy|brief|rewrite|draft)\b/i],
];

const titleOf = (sentence: string) => {
  const words = sentence
    .replace(/[^\p{L}\p{N}\s'-]/gu, '')
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(' ');
  return words ? words[0].toUpperCase() + words.slice(1) : 'Step';
};

/** A first draft without a model: one step per sentence, each given to the agent it sounds like. */
export function draftFromWords(description: string, agentNames: string[]): WorkflowDraft {
  const words = description.toLowerCase();
  const close = BUILT_IN_WORKFLOWS.map((workflow) => ({
    workflow,
    hits: `${workflow.name} ${workflow.description}`
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((word) => word.length > 4 && words.includes(word)).length,
  })).sort((a, b) => b.hits - a.hits)[0];

  const parts = description
    .split(/(?:\.\s+|\n+|;\s*|,?\s+(?:and )?then\s+|\s+after that\s+)/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 8)
    .slice(0, 7);

  if (parts.length < 2 && close && close.hits >= 3) {
    const { name, description: about, category, inputs, steps } = close.workflow;
    return { name: `${name} (mine)`.slice(0, 60), description: about, category, inputs, steps };
  }

  const steps = (parts.length > 0 ? parts : [description.trim()]).map((part, index) => ({
    title: titleOf(part),
    agent:
      AGENT_WORDS.find(([name, pattern]) => agentNames.includes(name) && pattern.test(part))?.[0] ??
      '',
    task: `${part.replace(/\.$/, '')}. Use the results of the earlier steps.${index === 0 ? ' Topic: {{topic}}.' : ''}`,
    approve: false,
  }));
  steps.push({
    title: 'Check and sum up',
    agent: '',
    task: 'Check the work of every step against the facts given, fix what is wrong and give a short summary with what is ready to use.',
    approve: false,
  });
  return parseWorkflow(
    {
      name: titleOf(description),
      description: description.trim().split(/\.\s/)[0].slice(0, 160),
      category: 'Content',
      inputs: [{ key: 'topic', label: 'What this run is about', long: true }],
      steps,
    },
    agentNames
  );
}

export interface DraftResult {
  draft: WorkflowDraft;
  /** False when the model could not help and the simple draft was used. */
  byModel: boolean;
}

export async function draftWorkflow(
  description: string,
  agentNames: string[]
): Promise<DraftResult> {
  try {
    const answer = await askForJson(
      'You design marketing workflows.',
      draftPrompt(description, agentNames)
    );
    return { draft: parseWorkflow(answer, agentNames), byModel: true };
  } catch (error) {
    console.warn('[Brandy] Model draft failed, using the simple draft:', error);
    return { draft: draftFromWords(description, agentNames), byModel: false };
  }
}
