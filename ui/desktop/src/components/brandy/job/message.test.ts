import { describe, expect, it } from 'vitest';
import { factsOf, hasDetails } from './DetailsSheet';
import { withQuote } from './Quoted';

describe('withQuote', () => {
  it('puts the passage in front of the answer', () => {
    expect(withQuote('One\n\nTwo', 'Why?')).toBe('> One\n>\n> Two\n\nWhy?');
  });

  it('leaves a message without a passage or without a text alone', () => {
    expect(withQuote(null, 'Why?')).toBe('Why?');
    expect(withQuote('One', '')).toBe('');
  });

  it('only shortens what the model already knows', () => {
    const long = 'a'.repeat(900);
    expect(withQuote(long, 'Why?')).toBe(`> ${'a'.repeat(600)}…\n\nWhy?`);
    expect(withQuote(long, 'Why?', false)).toBe(`> ${long}\n\nWhy?`);
  });
});

describe('factsOf', () => {
  const usage = {
    inputTokens: 1200,
    outputTokens: 340,
    cacheReadTokens: 800,
    cost: 0.0123,
    costSource: 'estimated',
    elapsedMs: 4200,
  } as const;
  const fact = (name: string, provider: string | null) =>
    factsOf(usage, provider).find(([key]) => key === name)?.[1];

  it('says what an answer took', () => {
    expect(fact('Tokens read', 'openai')).toBe('1.2k');
    expect(fact('Already known from before', 'openai')).toBe('800 (67%)');
    expect(fact('Speed', 'openai')).toBe('81.0 tokens a second');
    expect(fact('Cost', 'openai')).toBe('About $0.012');
  });

  it('shows no price where nobody pays by use', () => {
    expect(fact('Cost', 'chatgpt_plan')).toBe('Included in your ChatGPT plan');
    expect(fact('Cost', 'local')).toBeUndefined();
  });

  it('has nothing to show when nothing was measured', () => {
    expect(hasDetails(undefined, [])).toBe(false);
    expect(hasDetails({ inputTokens: null }, [])).toBe(false);
    expect(hasDetails(undefined, ['thinking off'])).toBe(true);
  });
});
