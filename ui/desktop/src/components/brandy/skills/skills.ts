import { getAcpClient } from '../../../acp/acpConnection';
import { listSkillSources } from '../../../acp/sources';
import { getInitialWorkingDir } from '../../../utils/workingDir';

export interface Skill {
  name: string;
  description: string;
  instructions: string;
  path: string;
  /** `other` belongs to another AI tool of the user, `found` is in the folder of a job. */
  origin: 'mine' | 'ours' | 'plugin' | 'found' | 'other';
  plugin?: string;
  /** If agents pick a skill of another tool by themselves. */
  wanted?: boolean;
}

export type SkillDraft = Pick<Skill, 'name' | 'description' | 'instructions'>;

/** Answers questions about the app itself. Not something to pick by hand. */
const HIDDEN = 'goose-doc-guide';

/** The files say when an agent should use a skill. People want to read what it does. */
export const OURS: { title: string; skills: Record<string, string> }[] = [
  {
    title: 'Google and AI search',
    skills: {
      'seo-audit': 'Finds what keeps your site down in Google and what to fix first.',
      'ai-search-audit':
        'Checks if ChatGPT, Gemini, Perplexity and Claude can read and mention you.',
      'refresh-old-content': 'Picks the old articles to update, merge or remove.',
    },
  },
  {
    title: 'Documents, images and videos',
    skills: {
      'make-documents': 'Makes plans, reports and lists as a designed PDF, Word or Excel file.',
      'make-posts': 'Makes carousels and posts as finished images, in the size of each platform.',
      'make-reels': 'Makes short videos with moving text, numbers and pictures.',
      'photos-and-footage': 'Gets photos, filmed video and voices from the services you connect.',
    },
  },
  {
    title: 'Writing',
    skills: {
      'write-article': 'Writes or rewrites a blog post, article or guide.',
      'content-brief': 'Works out what an article has to cover before anyone writes it.',
      'build-page': 'Builds a landing page in your colors, with facts from your site.',
      'landing-page-review': 'Shows why visitors leave a page and what to change first.',
    },
  },
  {
    title: 'Social, email and reviews',
    skills: {
      'social-week': 'Turns one idea or article into a week of posts.',
      'join-conversations': 'Finds posts worth answering and drafts the replies.',
      'email-series': 'Writes newsletters, welcome emails and win-back emails.',
      'answer-reviews': 'Writes replies to customer reviews and finds the patterns in them.',
    },
  },
  {
    title: 'Outreach and press',
    skills: {
      'cold-outreach': 'Writes first messages and follow-ups to people who don’t know you yet.',
      'find-prospects': 'Finds leads, partners, creators and sites that could link to you.',
      'press-pitch': 'Finds a news angle and writes the pitch or press release.',
    },
  },
  {
    title: 'Plans, research and reports',
    skills: {
      'campaign-plan': 'Plans a launch, a campaign or the next 30 to 90 days.',
      'weekly-report': 'Turns your exports into a clear marketing report.',
      'ads-check': 'Finds wasted money in a Google Ads or Meta Ads export.',
      'competitor-watch': 'Compares you with competitors and spots what they changed.',
      'web-search': 'Looks up news, prices, companies and pages.',
      'brand-setup': 'Reads your website and fills in what agents know about your brand.',
    },
  },
];

const OUR_WORDS: Record<string, string> = Object.assign({}, ...OURS.map(({ skills }) => skills));

export const isOurs = (name: string): boolean => name in OUR_WORDS;

export const skillWords = ({ name, description, origin }: Skill): string =>
  (origin === 'ours' && OUR_WORDS[name]) || description;

function originOf(name: string, file: string): Pick<Skill, 'origin' | 'plugin'> {
  // Windows gives the engine the long form of a path, which starts with \\?\.
  const path = file.replace(/\\/g, '/').replace(/^\/\/\?\//, '');
  const plugin = path.match(/\/\.agents\/plugins\/([^/]+)\//)?.[1];
  if (plugin) return { origin: 'plugin', plugin };
  const root = String(window.appConfig?.get('GOOSE_PATH_ROOT') ?? '').replace(/\\/g, '/');
  if (!path.startsWith(`${root}/config/skills/`)) return { origin: 'found' };
  return { origin: isOurs(name) ? 'ours' : 'mine' };
}

export async function listSkills(): Promise<Skill[]> {
  const [sources, others] = await Promise.all([
    listSkillSources(getInitialWorkingDir()),
    window.electron.brandy.skills.others(),
  ]);
  return sources
    .filter((source) => source.name !== HIDDEN)
    .map((source) => ({
      name: source.name,
      description: source.description,
      instructions: source.content,
      path: source.path,
      ...(source.name in others
        ? { origin: 'other', wanted: others[source.name] }
        : originOf(source.name, source.path)),
    }));
}

export async function saveSkill(draft: SkillDraft, path?: string): Promise<string> {
  if (!path) {
    return window.electron.createSource({
      kind: 'skill',
      title: draft.name,
      description: draft.description,
      content: draft.instructions,
    });
  }
  const client = await getAcpClient();
  await client.goose.sourcesUpdate_unstable({
    type: 'skill',
    path,
    name: draft.name,
    description: draft.description,
    content: draft.instructions,
  });
  return draft.name;
}

export async function deleteSkill({ path }: Skill): Promise<void> {
  const client = await getAcpClient();
  await client.goose.sourcesDelete_unstable({ type: 'skill', path });
}

export const withSkill = (name: string) => ({ state: { draft: `Use the ${name} skill for ` } });
