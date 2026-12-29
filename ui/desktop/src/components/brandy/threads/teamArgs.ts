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
