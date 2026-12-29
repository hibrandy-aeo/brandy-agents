import { describe, expect, it } from 'vitest';
import { findSections, SETTINGS_SECTIONS, settingsSection } from './sections';

const ids = (words: string) => findSections(words).map((group) => group.map(({ id }) => id));

describe('findSections', () => {
  it('finds a section by what is on it, and leaves out empty groups', () => {
    expect(ids('dark')).toEqual([['appearance']]);
    expect(ids('remember')).toEqual([['memory']]);
    expect(ids('gemini PLAN')).toEqual([['models']]);
    expect(ids('permissions')).toEqual([['guardrails'], ['advanced']]);
    expect(ids('zebra')).toEqual([]);
  });

  it('shows everything before the first letter', () => {
    expect(ids('').flat()).toEqual(SETTINGS_SECTIONS.map(({ id }) => id));
  });
});

it('still knows the names of older links', () => {
  expect(['local-inference', 'updates', 'nowhere', null].map(settingsSection)).toEqual([
    'local',
    'updates',
    'general',
    'general',
  ]);
});
