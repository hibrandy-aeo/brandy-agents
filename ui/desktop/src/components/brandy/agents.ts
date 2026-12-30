import {
  Bot,
  Handshake,
  Mail,
  Megaphone,
  MessagesSquare,
  Newspaper,
  PenLine,
  Search,
  Sparkles,
  Star,
  Telescope,
  type LucideIcon,
} from 'lucide-react';
import { getAcpClient } from '../../acp/acpConnection';
import type { IconName } from './marks';
import type { Chosen } from './models/useChangeModel';

export interface MarketingAgent {
  name: string;
  description: string;
  instructions: string;
  path: string;
  builtIn: boolean;
}

export interface StarterTask {
  icon: IconName;
  label: string;
  prompt: string;
}

interface AgentLook {
  icon: LucideIcon;
  short: string;
  starters: StarterTask[];
}

/** Only offered until there is a brand. */
export const SET_UP = 'Set up my brand';

/** The manager answers when no specialist is picked. It is the app's default behaviour. */
export const MANAGER: AgentLook = {
  icon: Sparkles,
  short: 'Brandy',
  starters: [
    {
      icon: 'brand',
      label: SET_UP,
      prompt: 'Set up my brand. My website is ',
    },
    {
      icon: 'chart',
      label: 'Find my 5 best marketing moves',
      prompt:
        'Look at my website and tell me the five marketing moves that would help most right now, in order. My website is ',
    },
    {
      icon: 'rocket',
      label: 'Plan a launch with the team',
      prompt:
        'Plan a 30 day launch campaign and give each part to the right agent. I am launching ',
    },
    {
      icon: 'calendar',
      label: 'Turn one article into a week of posts',
      prompt: 'Turn this article into a week of posts for X and LinkedIn: ',
    },
  ],
};

export const BUILT_IN_AGENTS: Record<string, AgentLook> = {
  'SEO Specialist': {
    icon: Search,
    short: 'SEO',
    starters: [
      {
        icon: 'search',
        label: 'Audit my site',
        prompt: 'Run an SEO audit and give me the top fixes for ',
      },
      {
        icon: 'chart',
        label: 'Find quick wins in Search Console',
        prompt: 'Find the quickest search wins in this Search Console export: ',
      },
      {
        icon: 'edit',
        label: 'Rewrite my title and description',
        prompt: 'Check this page and rewrite its title and description: ',
      },
      {
        icon: 'file',
        label: 'Fix pages that lost visits',
        prompt: 'Help me decide which old pages to update, merge or redirect on ',
      },
    ],
  },
  'AI Search Specialist': {
    icon: Sparkles,
    short: 'AI search',
    starters: [
      {
        icon: 'globe',
        label: 'Can AI read my site?',
        prompt: 'Check if AI assistants can read and understand ',
      },
      {
        icon: 'chat',
        label: 'Questions buyers ask AI',
        prompt:
          'List the questions buyers ask AI assistants about my category, and which of my pages answer them. My website is ',
      },
      {
        icon: 'edit',
        label: 'Write answers AI can cite',
        prompt: 'Rewrite this page so AI assistants can cite it: ',
      },
      {
        icon: 'link',
        label: 'Find made-up URLs',
        prompt: 'Find addresses that AI assistants invented for my site in this log file: ',
      },
    ],
  },
  'Content Writer': {
    icon: PenLine,
    short: 'Content',
    starters: [
      { icon: 'edit', label: 'Write an article', prompt: 'Write an article in my voice about ' },
      {
        icon: 'file',
        label: 'Make a content brief',
        prompt: 'Make a content brief for the question: ',
      },
      {
        icon: 'view',
        label: 'Fix my landing page',
        prompt: 'Review this landing page and rewrite the weak parts: ',
      },
      {
        icon: 'book',
        label: 'Learn my writing voice',
        prompt: 'Read these pieces I wrote and learn my voice: ',
      },
    ],
  },
  'Social and Engagement': {
    icon: MessagesSquare,
    short: 'Social',
    starters: [
      {
        icon: 'calendar',
        label: 'Plan a week of posts',
        prompt: 'Plan a week of posts for X and LinkedIn about ',
      },
      {
        icon: 'reply',
        label: 'Draft replies to comments',
        prompt: 'Draft replies to these comments: ',
      },
      {
        icon: 'chat',
        label: 'Join conversations',
        prompt: 'Which of these posts are worth joining, and what should I reply? ',
      },
      {
        icon: 'edit',
        label: 'Sharpen my post',
        prompt: 'Give me three stronger openings for this post: ',
      },
    ],
  },
  'Outreach Rep': {
    icon: Handshake,
    short: 'Outreach',
    starters: [
      {
        icon: 'search',
        label: 'Find the right companies',
        prompt: 'Help me define my ideal customer and find 20 companies that fit. We sell ',
      },
      {
        icon: 'mail',
        label: 'Write a cold email',
        prompt: 'Write a short cold email and two follow-ups for ',
      },
      {
        icon: 'globe',
        label: 'Research one company',
        prompt: 'Find one true and specific reason to contact ',
      },
      {
        icon: 'edit',
        label: 'Improve my email',
        prompt: 'Make this outreach email shorter and more personal: ',
      },
    ],
  },
  'PR Agent': {
    icon: Newspaper,
    short: 'PR',
    starters: [
      { icon: 'search', label: 'Find my story', prompt: 'Find three news angles in this: ' },
      { icon: 'mail', label: 'Pitch a journalist', prompt: 'Write a pitch to a journalist about ' },
      { icon: 'file', label: 'Write a press release', prompt: 'Write a press release about ' },
      {
        icon: 'reply',
        label: 'Answer a journalist request',
        prompt: 'Help me answer this journalist request: ',
      },
    ],
  },
  'Review Manager': {
    icon: Star,
    short: 'Reviews',
    starters: [
      { icon: 'reply', label: 'Reply to reviews', prompt: 'Draft replies to these reviews: ' },
      { icon: 'chat', label: 'Handle a bad review', prompt: 'Help me answer this bad review: ' },
      {
        icon: 'chart',
        label: 'Find patterns',
        prompt: 'What do customers keep praising and complaining about in these reviews? ',
      },
      {
        icon: 'heart',
        label: 'Ask for reviews',
        prompt: 'Write an honest review request for customers of ',
      },
    ],
  },
  'Ads Manager': {
    icon: Megaphone,
    short: 'Ads',
    starters: [
      {
        icon: 'chart',
        label: 'Find wasted spend',
        prompt: 'Find wasted spend in this ads export: ',
      },
      {
        icon: 'edit',
        label: 'Write Google ads',
        prompt: 'Write Google search ads that fit the limits for this page: ',
      },
      {
        icon: 'view',
        label: 'Check ad and page match',
        prompt: 'Does this landing page keep the promise of my ad? Page: ',
      },
      {
        icon: 'link',
        label: 'Make tracking links',
        prompt: 'Make tracking links for this campaign: ',
      },
    ],
  },
  'Email Marketer': {
    icon: Mail,
    short: 'Email',
    starters: [
      {
        icon: 'mail',
        label: 'Write a welcome series',
        prompt: 'Write a welcome email series for new sign-ups of ',
      },
      { icon: 'file', label: 'Write a newsletter', prompt: 'Write this week’s newsletter about ' },
      {
        icon: 'edit',
        label: 'Better subject lines',
        prompt: 'Give me five subject lines with preview text for this email: ',
      },
      {
        icon: 'heart',
        label: 'Win back quiet readers',
        prompt: 'Write a win-back email for people who stopped reading ',
      },
    ],
  },
  'Market Researcher': {
    icon: Telescope,
    short: 'Research',
    starters: [
      {
        icon: 'list',
        label: 'Compare competitors',
        prompt: 'Compare my product with these competitors. My site: ',
      },
      {
        icon: 'eye',
        label: 'Watch a competitor',
        prompt: 'Record what this competitor offers now, so we can see changes later: ',
      },
      {
        icon: 'chat',
        label: 'Learn how buyers talk',
        prompt: 'Pull out the exact phrases customers use in this text: ',
      },
      {
        icon: 'search',
        label: 'Size up an idea',
        prompt: 'Research whether this marketing idea makes sense: ',
      },
    ],
  },
};

export function agentLook(agent: MarketingAgent | null): AgentLook {
  if (!agent) return MANAGER;
  return BUILT_IN_AGENTS[agent.name] ?? { icon: Bot, short: agent.name, starters: [] };
}

const configAgentsDir = () =>
  `${String(window.appConfig?.get('GOOSE_PATH_ROOT') ?? '')}/config/agents/`.replace(/\\/g, '/');

export const AGENTS_CHANGED = 'brandy:agents-changed';

export async function listAgents(): Promise<MarketingAgent[]> {
  const client = await getAcpClient();
  const { sources } = await client.goose.sourcesList_unstable({ type: 'agent' });
  const dir = configAgentsDir();
  const order = Object.keys(BUILT_IN_AGENTS);
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  return sources
    .filter((source) => source.path.replace(/\\/g, '/').includes(dir))
    .map((source) => ({
      name: source.name,
      description: source.description,
      instructions: source.content,
      path: source.path,
      builtIn: source.name in BUILT_IN_AGENTS,
    }))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}

export async function saveAgent(
  agent: Pick<MarketingAgent, 'name' | 'description' | 'instructions'>,
  path?: string
): Promise<void> {
  if (path) {
    const client = await getAcpClient();
    await client.goose.sourcesUpdate_unstable({
      type: 'agent',
      path,
      name: agent.name,
      description: agent.description,
      content: agent.instructions,
    });
  } else {
    await window.electron.createSource({
      kind: 'agent',
      title: agent.name,
      description: agent.description,
      content: agent.instructions,
    });
  }
  window.dispatchEvent(new CustomEvent(AGENTS_CHANGED));
}

export async function restoreAgents(names: string[]): Promise<void> {
  await window.electron.brandy.agents.restore(names);
  window.dispatchEvent(new CustomEvent(AGENTS_CHANGED));
}

export async function deleteAgent(path: string): Promise<void> {
  const client = await getAcpClient();
  await client.goose.sourcesDelete_unstable({ type: 'agent', path });
  window.dispatchEvent(new CustomEvent(AGENTS_CHANGED));
}

export function agentNameFromRecipe(instructions?: string | null): string | undefined {
  return /^You are now working as the (.+)\. Answer as (?:this specialist|these specialists)\./.exec(
    instructions ?? ''
  )?.[1];
}

/** A chat name from the first message. Saves the extra AI call that would name the chat. */
export function chatTitle(firstMessage: string): string {
  const topic = firstMessage.trim().replace(/\s+/g, ' ');
  return topic.length > 48 ? `${topic.slice(0, 47).trimEnd()}…` : topic;
}

/** The engine starts a chat or a scheduled task with the model that its recipe names. */
export const modelSettings = (model?: Chosen) =>
  model && { settings: { goose_provider: model.provider, goose_model: model.model } };

/** The chat is set up as this agent. The title keeps chats apart in the history. */
export function agentRecipe(agent: MarketingAgent, firstMessage: string, model?: Chosen) {
  const short = chatTitle(firstMessage);
  return {
    version: '1.0.0',
    title: short ? `${agentLook(agent).short}: ${short}` : agent.name,
    description: agent.description,
    instructions: `You are now working as the ${agent.name}. Answer as this specialist.\n\n${agent.instructions}`,
    ...modelSettings(model),
  };
}
