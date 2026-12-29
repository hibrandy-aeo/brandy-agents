import { describe, expect, it } from 'vitest';
import { firstLine } from './useThreads';

describe('the line under a thread', () => {
  it.each([
    ['**Done.** The `plan` is ready.', 'Done. The plan is ready.'],
    ['[Download your calendar](sandbox:/mnt/data/Moss-Ember-Winter-We…', 'Download your calendar'],
    ['See [the plan](plan.md) and ![a picture](a.png)', 'See the plan and a picture'],
    [
      'Here are the numbers: | Metric | Value | |------|-----| | Clicks | 1,157',
      'Here are the numbers',
    ],
    ['Here you go:\n\n| Metric | Value |\n| :--- | :--- |', 'Here you go'],
    ['Post it on LinkedIn | X | Threads', 'Post it on LinkedIn | X | Threads'],
    ['Use [brackets] as they are', 'Use [brackets] as they are'],
    ['/compact', 'Summed up the older part'],
  ])('%j', (text, line) => expect(firstLine(text)).toBe(line));
});
