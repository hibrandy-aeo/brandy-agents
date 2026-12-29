import { describe, expect, it } from 'vitest';
import type { MarketingAgent } from '../agents';
import { nameless } from './automationRows';
import { cronToTiming, describeCron, readRepeat, timingToCron } from './automations';
import {
  automationRecipe,
  buildStepMessages,
  fillTask,
  inputKeysUsed,
  parseStepMessage,
  parseWholeRun,
  parseWorkflow,
} from './compile';
import { READ_ONLY_TOOLS } from '../safeTools';
import { draftFromWords } from './draft';
import { BUILT_IN_WORKFLOWS } from './library';
import { shortName, slugifyName } from './text';
import { exportableWorkflow } from './files';

const agent = (name: string): MarketingAgent =>
  ({
    name,
    path: `/agents/${name}.md`,
    description: '',
    instructions: `Rules of ${name}.`,
  }) as MarketingAgent;
const AGENT_NAMES = [
  'SEO Specialist',
  'AI Search Specialist',
  'Content Writer',
  'Social and Engagement',
  'Outreach Rep',
  'PR Agent',
  'Review Manager',
  'Ads Manager',
  'Email Marketer',
  'Market Researcher',
];
const AGENTS = AGENT_NAMES.map(agent);

describe('ready-made workflows', () => {
  it('has unique ids and names', () => {
    expect(new Set(BUILT_IN_WORKFLOWS.map((w) => w.id)).size).toBe(BUILT_IN_WORKFLOWS.length);
    expect(new Set(BUILT_IN_WORKFLOWS.map((w) => w.name)).size).toBe(BUILT_IN_WORKFLOWS.length);
  });

  it.each(BUILT_IN_WORKFLOWS)('$name is complete', (workflow) => {
    expect(workflow.steps.length).toBeGreaterThanOrEqual(2);
    expect(workflow.description.length).toBeGreaterThan(20);
    const keys = workflow.inputs.map((input) => input.key);
    // Every blank in a task has a question, and every question is used.
    expect([...inputKeysUsed(workflow)].sort()).toEqual([...keys].sort());
    for (const step of workflow.steps) {
      expect(step.task.length).toBeGreaterThan(30);
      if (step.agent) expect(AGENT_NAMES).toContain(step.agent);
    }
    // The last step never waits: there is nothing after it to continue to.
    expect(workflow.steps[workflow.steps.length - 1].approve).toBe(false);
    if (workflow.suggestedCron)
      expect(describeCron(workflow.suggestedCron)).not.toBe(workflow.suggestedCron);
  });
});

describe('step messages', () => {
  const workflow = BUILT_IN_WORKFLOWS[0];
  const values = Object.fromEntries(workflow.inputs.map((input) => [input.key, 'example.com']));
  const messages = buildStepMessages(workflow, values, AGENTS);

  it('builds one message per step that the chat can read back', () => {
    expect(messages).toHaveLength(workflow.steps.length);
    messages.forEach((message, index) => {
      const parsed = parseStepMessage(message);
      expect(parsed?.number).toBe(index + 1);
      expect(parsed?.total).toBe(workflow.steps.length);
      expect(parsed?.title).toBe(workflow.steps[index].title);
      expect(message).not.toContain('{{');
    });
  });

  it("sends an agent's own rules once only", () => {
    const repeated = {
      ...workflow,
      steps: [workflow.steps[0], { ...workflow.steps[0], id: 'again' }],
    };
    const [first, second] = buildStepMessages(repeated, values, AGENTS);
    const name = workflow.steps[0].agent;
    expect(first).toContain(`Rules of ${name}.`);
    expect(second).not.toContain(`Rules of ${name}.`);
  });

  it('leaves ordinary messages alone', () => {
    expect(parseStepMessage('Workflow step ideas for my launch')).toBeNull();
    expect(parseStepMessage('hello')).toBeNull();
  });

  it('marks missing answers', () => {
    expect(fillTask('Check {{website}} and {{ topic }}', { website: ' a.com ' })).toBe(
      'Check a.com and not given'
    );
  });
});

describe('automations', () => {
  it('has a readable name before the rest about it is known', () => {
    const nameOf = (id: string) => nameless({ id, cron: '' }).name;
    expect(nameOf('a-week-of-social-posts-my8ezgwp')).toBe('A week of social posts');
    expect(nameOf('daily-monitors')).toBe('Daily monitors');
  });

  it('writes the whole workflow into one unattended job', () => {
    const workflow = BUILT_IN_WORKFLOWS[0];
    const recipe = automationRecipe(workflow, { website: 'example.com' }, AGENTS, true);
    expect(recipe.prompt).toContain('Step 1:');
    expect(recipe.prompt).toContain(`Step ${workflow.steps.length}:`);
    expect(recipe.instructions).toContain('never send, publish, post');
    const names = (recipe.extensions ?? []).map((extension) => extension.name);
    expect(names).toEqual(['marketing', 'search', 'memory']);
    expect(READ_ONLY_TOOLS).not.toContain('save_draft');
    expect(automationRecipe(workflow, {}, AGENTS, false).extensions).toBeUndefined();
  });

  it.each([
    [{ repeat: 'day', time: '07:30', weekday: 1, monthDay: 1 }, '0 30 7 * * *'],
    [{ repeat: 'weekday', time: '09:00', weekday: 1, monthDay: 1 }, '0 0 9 * * MON-FRI'],
    [{ repeat: 'week', time: '16:05', weekday: 5, monthDay: 1 }, '0 5 16 * * FRI'],
    [{ repeat: 'week', time: '08:00', weekday: 0, monthDay: 1 }, '0 0 8 * * SUN'],
    [{ repeat: 'month', time: '10:00', weekday: 1, monthDay: 31 }, '0 0 10 28 * *'],
  ] as const)('turns %o into %s and back', (timing, cron) => {
    expect(timingToCron(timing)).toBe(cron);
    const back = cronToTiming(cron);
    expect(back.repeat).toBe(timing.repeat);
    expect(back.time).toBe(timing.time);
    if (timing.repeat === 'week') expect(back.weekday).toBe(timing.weekday);
  });

  it('can be read back by the job screen and knows its brand', () => {
    const workflow = BUILT_IN_WORKFLOWS[0];
    const recipe = automationRecipe(workflow, { website: '{{x}}' }, AGENTS, true, '# The brand');
    const run = parseWholeRun(recipe.prompt!);
    expect(run?.name).toBe(workflow.name);
    expect(run?.steps.map((step) => step.title)).toEqual(workflow.steps.map((step) => step.title));
    expect(run?.steps[0].task).not.toContain('Step 2');
    expect(recipe.instructions).toContain('# The brand');
    expect(recipe.prompt).not.toContain('{{');
    expect(parseWholeRun('Run the workflow "x" for me')).toBeNull();
  });

  it('reads number days too and says them in words', () => {
    expect(cronToTiming('0 0 9 * * 1')).toMatchObject({ repeat: 'week', weekday: 1 });
    expect(describeCron('0 0 9 * * MON')).toContain('Monday');
    expect(cronToTiming('nonsense').repeat).toBe('week');
  });
});

describe('readRepeat', () => {
  it.each([
    ['week', false, 'week'],
    ['weekly', true, 'week'],
    ['Weekdays', false, 'weekday'],
    ['week days', false, 'weekday'],
    ['monthly', false, 'month'],
    ['daily', false, 'day'],
    ['every', true, 'week'],
  ])('understands "%s"', (said, onDay, repeat) => {
    expect(readRepeat(said, onDay)).toBe(repeat);
  });
});

describe('workflow files and drafts', () => {
  it('exports and imports without loss', () => {
    const workflow = BUILT_IN_WORKFLOWS[1];
    const back = parseWorkflow(JSON.parse(exportableWorkflow(workflow)), AGENT_NAMES);
    expect(back.name).toBe(workflow.name);
    expect(back.inputs.map((input) => input.key)).toEqual(
      workflow.inputs.map((input) => input.key)
    );
    expect(
      back.steps.map(({ title, agent, task, approve }) => ({ title, agent, task, approve }))
    ).toEqual(
      workflow.steps.map(({ title, agent, task, approve }) => ({ title, agent, task, approve }))
    );
  });

  it('refuses files that are not workflows and tidies odd ones', () => {
    expect(() => parseWorkflow(null, AGENT_NAMES)).toThrow();
    expect(() => parseWorkflow({ name: 'x', steps: [] }, AGENT_NAMES)).toThrow();
    const odd = parseWorkflow(
      {
        name: 'x'.repeat(200),
        steps: [
          { task: 'Do {{thing}}', agent: 'seo specialist' },
          { title: 'empty' },
          { task: 'b', agent: 'Nobody' },
        ],
      },
      AGENT_NAMES
    );
    expect(odd.name.length).toBeLessThanOrEqual(60);
    expect(odd.steps).toHaveLength(2);
    expect(odd.steps[0].agent).toBe('SEO Specialist');
    expect(odd.steps[1].agent).toBe('');
    expect(odd.inputs.map((input) => input.key)).toEqual(['thing']);
  });

  it('drafts steps from plain words when no model answers', () => {
    const draft = draftFromWords(
      'Check my site for SEO problems, then write a post about the best fix and draft an email to my list.',
      AGENT_NAMES
    );
    expect(draft.steps.length).toBeGreaterThanOrEqual(2);
    expect(draft.name).not.toBe('');
    for (const step of draft.steps) expect(step.task).not.toBe('');
  });

  it('names a job after its first words', () => {
    expect(shortName('Write one friendly line about tea.')).toBe(
      'Write one friendly line about tea'
    );
    expect(shortName('Check the site for broken links and tell me what changed this week')).toBe(
      'Check the site for broken links and tell me what'
    );
    expect(shortName('x'.repeat(60))).toHaveLength(48);
  });

  it('makes safe ids from names', () => {
    expect(slugifyName('Café & Crème — weekly!')).toBe('cafe-creme-weekly');
  });
});

describe('run progress', () => {
  const user = (textContent: string) =>
    ({ role: 'user', content: [{ type: 'text', text: textContent }] }) as never;
  const assistant = (textContent: string) =>
    ({ role: 'assistant', content: [{ type: 'text', text: textContent }] }) as never;
  const step1 = 'Workflow step 1 of 2: First\nAgent: Brandy\n\nDo it';

  it('knows whether the current step is sent and answered', async () => {
    const { stepState } = await import('../job/useRunControl');
    expect(stepState({ current: 0 }, [])).toBe('unsent');
    expect(stepState({ current: 0 }, [user(step1)])).toBe('open');
    expect(stepState({ current: 0 }, [user(step1), assistant('  ')])).toBe('open');
    expect(stepState({ current: 0 }, [user(step1), assistant('Done.')])).toBe('answered');
    expect(stepState({ current: 0 }, [user(step1), assistant('Done.'), user('tool result')])).toBe(
      'answered'
    );
    expect(stepState({ current: 1 }, [user(step1), assistant('Done.')])).toBe('unsent');
  });
});
