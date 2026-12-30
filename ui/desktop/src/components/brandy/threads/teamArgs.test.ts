import { describe, expect, it } from 'vitest';
import { agentNameFromRecipe, type MarketingAgent } from '../agents';
import { sharedRole } from './role';
import { agentsNamed, guidesNamed } from './teamArgs';

const team = ['Writer', 'Content Writer', 'Social and Engagement', 'Market Researcher'].map(
  (name) => ({ name })
) as MarketingAgent[];
const found = (names: string) => agentsNamed(team, names).map(({ name }) => name);

describe('the agents of a thread', () => {
  it('finds one, also when a name has "and" in it or is a part of another', () => {
    expect(found('Social and Engagement')).toEqual(['Social and Engagement']);
    expect(found('content writer')).toEqual(['Content Writer']);
    expect(found('Writer')).toEqual(['Writer']);
    expect(found('Brandy')).toEqual([]);
  });

  it('finds several, however they are listed', () => {
    const three = ['Market Researcher', 'Social and Engagement', 'Content Writer'];
    expect(found('Market Researcher, Social and Engagement, Content Writer')).toEqual(three);
    expect(found('market researcher; social and engagement and content writer')).toEqual(three);
    expect(found('Content Writer + Writer')).toEqual(['Content Writer', 'Writer']);
  });

  it('names the team when nobody fits', () => {
    expect(() => found('Composer')).toThrow('There is no agent called "Composer"');
  });

  it('are all found again in the instructions of the thread', () => {
    const role = sharedRole(
      ['Content Writer', 'Writer'].map((name) => ({ name, instructions: '' }))
    );
    expect(agentNameFromRecipe(role)).toBe('Content Writer, Writer');
  });
});

describe('the guides of a thread', () => {
  const guides = [
    { name: 'make-posts', instructions: '# Posts\n' },
    { name: 'web-search', instructions: '# Search' },
  ];

  it('are written out in full, whichever way a model names them', () => {
    const text = guidesNamed(guides, ['make-posts', 'unknown']);
    expect(text).toContain('do not open them again');
    expect(text).toContain('## make-posts\n\n# Posts');
    expect(text).not.toContain('Search');
    expect(guidesNamed(guides, '["brandy:make-posts", "Web Search"]')).toContain('# Search');
  });

  it('are left out when none is known', () => {
    expect(guidesNamed(guides, undefined)).toBe('');
    expect(guidesNamed(guides, ['unknown'])).toBe('');
  });
});
