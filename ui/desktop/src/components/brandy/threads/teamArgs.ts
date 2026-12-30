import type { MarketingAgent } from '../agents';

/** What an agent sent along, read kindly: small models are not exact. */
export const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
export const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '');

export function agentNamed(agents: MarketingAgent[], name: string): MarketingAgent | null {
  const wanted = plain(name);
  if (!wanted || ['brandy', 'none', 'nobody', 'null'].includes(wanted)) return null;
  const found =
    agents.find((agent) => plain(agent.name) === wanted) ??
    agents.find(
      (agent) => plain(agent.name).includes(wanted) || wanted.includes(plain(agent.name))
    );
  if (found) return found;
  throw new Error(
    `There is no agent called "${name}". The team: ${agents.map((agent) => agent.name).join(', ')}.`
  );
}

/** Small models write a list as one line. */
export const listOf = (value: unknown): string[] =>
  (Array.isArray(value)
    ? value
    : text(value)
        .replace(/^\[|\]$/g, '')
        .split(',')
  )
    .map((one) => text(one).replace(/^["']|["']$/g, ''))
    .filter(Boolean);

const MOST_GUIDES = 3;

/** What an agent reads first, so that it does not need a step of its own to open its guides. */
export function guidesNamed(
  guides: { name: string; instructions: string }[],
  names: unknown
): string {
  const wanted = listOf(names).map((name) => plain(name.replace(/^.*:/, '')));
  const found = guides
    .filter(({ name, instructions }) => wanted.includes(plain(name)) && instructions.trim())
    .slice(0, MOST_GUIDES);
  if (!found.length) return '';
  const parts = found.map(({ name, instructions }) => `## ${name}\n\n${instructions.trim()}`);
  return `\n\n# Guides for this job\n\nThey are open here in full, so do not open them again and start with the work. Open others only when the job needs them.\n\n${parts.join('\n\n')}`;
}

/** One thread can have several agents. They come in the order in which they were named. */
export function agentsNamed(agents: MarketingAgent[], names: string): MarketingAgent[] {
  if (agents.some(({ name }) => plain(name) === plain(names))) return [agentNamed(agents, names)!];
  let rest = plain(names);
  const found: { agent: MarketingAgent; at: number }[] = [];
  // A long name first, because a short one can be a part of it.
  for (const agent of [...agents].sort((a, b) => b.name.length - a.name.length)) {
    const name = plain(agent.name);
    const at = name ? rest.indexOf(name) : -1;
    if (at < 0) continue;
    found.push({ agent, at });
    rest = rest.replace(name, ' '.repeat(name.length));
  }
  if (found.length > 1) return found.sort((a, b) => a.at - b.at).map(({ agent }) => agent);
  const one = agentNamed(agents, names);
  return one ? [one] : [];
}
