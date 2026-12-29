// Offers the user the tools a job is missing, as a card with a button in the answer.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TOOLS } from '../../../ui/desktop/src/components/brandy/tools/catalog.ts';

const MOST = 3;
/** Not a web service, but connected in the same way. */
const CHROME = 'Chrome';

const plain = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');

const KNOWN = [...TOOLS, { name: CHROME, group: 'Browser', access: 'open' }];

function find(name) {
  const wanted = plain(name);
  if (!wanted) return undefined;
  return (
    KNOWN.find((tool) => plain(tool.name) === wanted) ??
    KNOWN.find((tool) => wanted.length > 2 && (plain(tool.name).startsWith(wanted) || wanted.startsWith(plain(tool.name))))
  );
}

/** The names of the tools that are on. The engine writes this file in one fixed shape. */
export function toolsThatAreOn(config) {
  const [, extensions = ''] = config.split(/^extensions:[ \t]*$/m);
  return extensions
    .split(/^(?= {2}\S)/m)
    .filter((entry) => /^ {4}enabled:\s*true/m.test(entry))
    .flatMap((entry) => /^ {4}name:\s*["']?(.+?)["']?\s*$/m.exec(entry)?.[1] ?? []);
}

function connected() {
  try {
    return new Set(toolsThatAreOn(readFileSync(path.join(process.env.BRANDY_CONFIG_DIR, 'config.yaml'), 'utf8')).map(plain));
  } catch {
    return new Set();
  }
}

const groups = () => {
  const names = Map.groupBy(KNOWN, (tool) => tool.group);
  return [...names].map(([group, tools]) => `${group}: ${tools.map((tool) => tool.name).join(', ')}`).join('\n');
};

export const offerConnection = {
  name: 'offer_connection',
  description:
    'Shows the user a card with a button to connect a service that this job needs, so they need not find out themselves what is missing. Use it whenever a service that you do not have would do the job, or do it better.',
  inputSchema: {
    type: 'object',
    properties: {
      services: { type: 'array', items: { type: 'string' }, description: 'One to three services that fit, the best one first. Photos and video: fal, Replicate, Runway. Voice: ElevenLabs. A talking presenter: HeyGen, Synthesia. Stock photos: Pexels, Unsplash. More web searches: Tavily. Pages that open only in Chrome, where the user is signed in: Chrome. Or the name of their email, CRM, ads, analytics or social tool.' },
      why: { type: 'string', description: 'What the user gets from it for this job, in one short sentence' },
    },
    required: ['services', 'why'],
  },
  run({ services, why }) {
    const asked = (Array.isArray(services) ? services : String(services).split(',')).map((name) => String(name).trim()).filter(Boolean);
    const found = [...new Map(asked.map(find).filter(Boolean).map((tool) => [tool.name, tool])).values()].slice(0, MOST);
    if (found.length === 0) {
      throw new Error(`None of these can be connected here. These can:\n${groups()}`);
    }
    const on = connected();
    const there = found.filter((tool) => on.has(plain(tool.name))).map((tool) => tool.name);
    const offered = found.filter((tool) => !there.includes(tool.name));
    const missing = offered.map((tool) => tool.name);
    const price = offered.some((tool) => tool.access !== 'open')
      ? 'the user needs an account there, which may cost money'
      : 'it is free and needs no account';
    if (missing.length === 0) return `${there.join(' and ')} is already connected. Use its tools now, and turn them on first if they are only in a list.`;
    return {
      text: [
        there.length > 0 && `${there.join(' and ')} is already connected, so use that if it can do the job.`,
        `A card with a button to connect ${missing.join(' or ')} is on the user's screen. In your answer, say in one sentence what it adds and that ${price}. Then go on with what you can make without it.`,
      ]
        .filter(Boolean)
        .join(' '),
      show: { brandyConnect: { services: missing, why: String(why).trim() } },
    };
  },
};
