import type { Reminder } from '../reminders/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudState, TeamTool } from '../../../brandy/api';
import { createUserMessage, type Message } from '../../../types/message';
import type { MarketingAgent } from '../agents';
import type { Automation } from '../workflows/types';
import type { Chosen } from '../models/useChangeModel';
import type { ThreadNote } from './types';

type Snapshot = {
  session?: { working_dir: string; provider_name: string };
  activePromptAttemptId?: string | null;
  messages: Message[];
};
const chats = new Map<string, Snapshot>();
const working = new Set<string>();
let notes: Record<string, ThreadNote> = {};
let models: Record<string, Chosen> = {};
let tight = false;
let made = 0;

vi.mock('../../../acp/chatSessionStore', () => ({
  acpChatSessionStore: { getSnapshot: (id: string) => chats.get(id) },
}));
vi.mock('../../../acp/chatSessionController', () => ({
  acpChatSessionController: { loadSession: vi.fn() },
}));
vi.mock('../../../acp/notes', () => ({ giveRole: vi.fn() }));
vi.mock('../../../acp/sessions', () => ({ acpRenameSession: vi.fn() }));
vi.mock('../../../sessions', () => ({
  createSession: vi.fn(async () => {
    const id = `t${++made}`;
    chats.set(id, { messages: [] });
    return { id };
  }),
}));
vi.mock('../agents', () => ({
  listAgents: vi.fn(),
  agentRecipe: vi.fn(() => ({ title: 'x' })),
  modelSettings: vi.fn((model?: Chosen) => ({ settings: model })),
}));
let schedules: Automation[] = [];
const paused = new Set<string>();
vi.mock('../../../acp/schedules', () => ({
  acpListSchedules: async () =>
    schedules.map(({ id, cron }) => ({ id, cron, paused: paused.has(id) })),
}));
const keep = (changed: Automation) => {
  schedules = [...schedules.filter(({ id }) => id !== changed.id), changed];
};
vi.mock('../workflows/automations', async (original) => ({
  ...(await original<object>()),
  createAutomation: vi.fn(async ({ agent, ...draft }, _agents, before) => {
    const made = { ...before, id: 'auto', ...draft, agent: agent?.name };
    keep(made);
    return made;
  }),
  retimeAutomation: vi.fn(async (before, change) => keep({ ...before, ...change })),
  turnAutomation: vi.fn(async ({ id }, on) => (on ? paused.delete(id) : paused.add(id))),
  deleteAutomation: vi.fn(async (gone) => {
    schedules = schedules.filter(({ id }) => id !== gone);
  }),
}));
let reminders: Reminder[] = [];
vi.mock('../workflows/store', () => ({
  NO_BRAND: 'none',
  newId: (kind: string) => `${kind}-${reminders.length}`,
  useReminderList: vi.fn(),
  readReminders: async () => reminders,
  changeReminders: async (change: (all: Reminder[]) => Reminder[]) => {
    reminders = change(reminders);
  },
  listAutomations: async () => schedules,
  readSpace: async () => ({ chats: { tea: 'lead' }, pins: {}, views: {} }),
  readThreadNotes: async () => notes,
  readAgentModels: async () => models,
  noteThread: async (id: string, note: Partial<ThreadNote>) => {
    notes = { ...notes, [id]: { ...notes[id], ...note } };
  },
}));
vi.mock('../skills/skills', () => ({
  listSkills: async () => [{ name: 'Campaign Plan', instructions: 'Start with the goal.' }],
}));
vi.mock('./sessions', () => ({ loadSessions: vi.fn(async () => []) }));
vi.mock('./status', () => ({
  isWorking: (id: string) => working.has(id),
  statusOf: (id: string) => (working.has(id) ? { state: 'working' } : undefined),
}));
const mail: [string, string][] = [];
vi.mock('./mail', () => ({
  hasMail: (id: string) => mail.some(([to]) => to === id) && !working.has(id) && !done.has(id),
  sendMail: (id: string, { msg }: { msg: string }) => mail.push([id, msg]),
}));
const done = new Set<string>();

const { agentRecipe, listAgents } = await import('../agents');
const { createSession } = await import('../../../sessions');
const { createAutomation, retimeAutomation, turnAutomation } =
  await import('../workflows/automations');
const { answerLead, answerWaiting, goOnWithTeam, leaveTeam, onFinished } = await import('./team');
const { GO_ON, isLeftOver } = await import('./leftOver');
const { acpChatSessionController } = await import('../../../acp/chatSessionController');
const { fromThread, parseFromLead, parseFromThread, sharedRole } = await import('./role');
const { parseUpdate } = await import('./update');

const says = (text: string): Message => ({
  ...createUserMessage(text),
  role: 'assistant',
});
const ask = (tool: TeamTool, args: Record<string, unknown>) =>
  answerLead({ id: 'r', session: 'lead', tool, args, until: 0 }, []);
const start = (title: string, agent = '') =>
  ask('start_thread', { title, task: `Do ${title}`, agent });
const finish = async (id: string, answer: string) => {
  const session = { working_dir: '/tea', provider_name: 'openai' };
  chats.set(id, { session, ...chats.get(id), messages: [createUserMessage('Go'), says(answer)] });
  done.add(id);
  onFinished(id);
  await vi.advanceTimersByTimeAsync(2000);
};
const toLead = () => mail.filter(([to]) => to === 'lead').map(([, msg]) => msg);

describe('the team', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    chats.clear();
    working.clear();
    done.clear();
    mail.length = 0;
    notes = {};
    models = {};
    made = 0;
    tight = false;
    schedules = [];
    paused.clear();
    chats.set('lead', {
      session: { working_dir: '/tea', provider_name: 'openai' },
      activePromptAttemptId: 'turn-1',
      messages: [],
    });
    vi.mocked(listAgents).mockResolvedValue([
      { name: 'SEO Specialist', instructions: '' },
      { name: 'Social Media Manager', instructions: '' },
    ] as MarketingAgent[]);
    Object.assign(window, {
      electron: {
        brandy: {
          ram: { isTight: async () => tight },
          artifacts: {
            list: async () => [
              {
                id: 'plan',
                title: 'Plan',
                session: 't1',
                madeAt: Date.now(),
                files: [{ path: '/tea/plan.pdf' }],
              },
              {
                id: 'old',
                title: 'Old',
                session: 't1',
                madeAt: 1,
                files: [{ path: '/tea/old.pdf' }],
              },
            ],
          },
        },
      },
    });
  });

  it('opens a thread with the guides it needs', async () => {
    await ask('start_thread', {
      title: 'Plan',
      task: 'Plan it',
      guides: ['campaign-plan', 'none'],
    });
    const { instructions } = vi.mocked(createSession).mock.calls[0][1]!.agentRecipe as {
      instructions: string;
    };
    expect(instructions).toContain('## Campaign Plan\n\nStart with the goal.');
    await start('Plan again');
    expect(
      (vi.mocked(createSession).mock.calls[1][1]!.agentRecipe as { instructions: string })
        .instructions
    ).not.toContain('Guides for this job');
  });

  it('starts a thread in the folder of the brand, with the agent that was asked for', async () => {
    const reply = await start('Audit', 'seo');
    expect(createSession).toHaveBeenCalledWith('/tea', expect.anything());
    expect(notes.t1).toMatchObject({
      title: 'Audit',
      agent: 'SEO Specialist',
      brand: 'tea',
      lead: 'lead',
      reported: false,
      task: undefined,
    });
    expect(parseFromLead(mail[0][1])).toBe('Do Audit');
    expect(reply).toMatchObject({ show: { brandyThread: { id: 't1', agent: 'SEO Specialist' } } });
  });

  it('starts the work with a skill when it takes the skill for an agent', async () => {
    await start('A', 'campaign-plan');
    expect(mail[0][1]).toContain('Use the skill "Campaign Plan".');
  });

  it('names the team when it asks for somebody who is not there', async () => {
    await expect(start('Song', 'Composer')).rejects.toThrow(
      'The team: SEO Specialist, Social Media Manager.'
    );
    expect(createSession).not.toHaveBeenCalled();
  });

  it('puts agents that do one job together in one thread, in the order they were named', async () => {
    const reply = await start('Push', 'Social Media Manager, SEO Specialist');
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(notes.t1.agent).toBe('Social Media Manager, SEO Specialist');
    expect(reply).toMatchObject({
      text: expect.stringContaining('Social Media Manager, SEO Specialist are on it.'),
    });
    const { agentRecipe: recipe } = vi.mocked(createSession).mock.calls[0][1]!;
    expect(recipe!.instructions).toMatch(
      /^You are now working as the Social Media Manager, SEO Specialist\. Answer as/
    );
  });

  it('finds the shared thread by the name of one of its agents', async () => {
    await start('Push', 'Social Media Manager, SEO Specialist');
    const reply = await ask('message_thread', { thread: 'SEO Specialist', message: 'Shorter.' });
    expect(reply).toMatchObject({ show: { brandyThread: { id: 't1' } } });
  });

  it('keeps agents with different models apart, and takes the model that all share', async () => {
    const [one, other] = [
      { provider: 'openai', model: 'a' },
      { provider: 'openai', model: 'b' },
    ];
    models = { 'SEO Specialist': one };
    await expect(start('Push', 'SEO Specialist, Social Media Manager')).rejects.toThrow(
      'SEO Specialist: a, Social Media Manager: same as Brandy'
    );
    models = { 'SEO Specialist': one, 'Social Media Manager': other };
    await expect(start('Push', 'SEO Specialist, Social Media Manager')).rejects.toThrow(
      'can not share a thread'
    );
    expect(createSession).not.toHaveBeenCalled();
    models = { 'SEO Specialist': one, 'Social Media Manager': one };
    await start('Push', 'SEO Specialist, Social Media Manager');
    expect(notes.t1.service).toBe('openai');
  });

  it('lets an agent join whose own model is the one of Brandy', async () => {
    Object.assign(chats.get('lead')!.session!, { model_config: { model_name: 'a' } });
    models = { 'SEO Specialist': { provider: 'openai', model: 'a' } };
    await start('Push', 'SEO Specialist, Social Media Manager');
    expect(createSession).toHaveBeenCalledTimes(1);
  });

  it('tells agents in one thread only once what all of them have in common', () => {
    const always = '\n\n## Always\n\n- Never invent numbers.\n';
    const role = sharedRole([
      { name: 'A', instructions: `You are A.${always}` },
      { name: 'B', instructions: `You are B.${always}` },
      { name: 'Mine', instructions: 'Be kind.\n\n## Always\n\n- Smile.' },
    ]);
    expect(role.split('Never invent numbers.')).toHaveLength(2);
    expect(role).toContain('# B\n\nYou are B.');
    expect(role).toContain('- Smile.');
  });

  it('runs four side by side, and the fifth when one is done', async () => {
    for (const title of ['A', 'B', 'C', 'D', 'E']) await start(title);
    expect(mail.map(([to]) => to)).toEqual(['t1', 't2', 't3', 't4']);
    expect(notes.t5.task).toBe('Do E');
    await finish('t1', 'Done.');
    expect(mail.map(([to]) => to)).toContain('t5');
  });

  it('runs only two side by side when the computer is short of memory', async () => {
    tight = true;
    for (const title of ['A', 'B', 'C']) await start(title);
    expect(mail.map(([to]) => to)).toEqual(['t1', 't2']);
  });

  it('runs as many at once as the Brandy Cloud plan allows', async () => {
    chats.get('lead')!.session!.provider_name = 'brandy_cloud';
    Object.assign(window.electron.brandy, {
      cloud: { state: async () => ({ plan: { sideBySide: 2 } }) as CloudState },
    });
    for (const title of ['A', 'B', 'C']) await start(title);
    expect(mail.map(([to]) => to)).toEqual(['t1', 't2']);
  });

  it('works on one thing at a time with a model on this computer, after the lead is done', async () => {
    chats.get('lead')!.session!.provider_name = 'local';
    working.add('lead');
    await start('A');
    const reply = await start('B');
    expect(mail).toEqual([]);
    expect(reply).toMatchObject({ text: expect.stringContaining('next in line') });
    working.delete('lead');
    await finish('lead', 'They are on it.');
    expect(mail.map(([to]) => to)).toEqual(['t1']);
    await finish('t1', 'Done.');
    expect(mail.map(([to]) => to)).toContain('t2');
  });

  it('starts an agent with its own model, beside others of another service', async () => {
    const claude = { provider: 'claude-acp', model: 'sonnet' };
    models = { 'SEO Specialist': claude };
    await start('A', 'seo');
    await start('B', 'social');
    expect(vi.mocked(agentRecipe).mock.calls.map(([, , model]) => model)).toEqual([
      claude,
      undefined,
    ]);
    expect(notes.t1.service).toBe('claude-acp');
    expect(mail.map(([to]) => to)).toEqual(['t1', 't2']);
  });

  it('gives agents without a model of their own the one of this chat, not the last one picked', async () => {
    const big = { provider: 'openai', model: 'big' };
    Object.assign(chats.get('lead')!.session!, { model_config: { model_name: 'big' } });
    await start('A', 'social');
    await start('B');
    expect(vi.mocked(agentRecipe).mock.calls[0][2]).toEqual(big);
    expect(vi.mocked(createSession).mock.calls[1][1]).toMatchObject({
      agentRecipe: { settings: big },
    });
  });

  it('lets only the agents on this computer take turns when the rest works online', async () => {
    models = { 'SEO Specialist': { provider: 'local', model: 'small' } };
    working.add('lead');
    await start('A', 'seo');
    await start('B', 'seo');
    await start('C', 'social');
    expect(mail.map(([to]) => to)).toEqual(['t1', 't3']);
    await finish('t1', 'Done.');
    expect(mail.map(([to]) => to)).toContain('t2');
  });

  it('works online while the main chat keeps this computer busy', async () => {
    models = { 'SEO Specialist': { provider: 'openai', model: 'big' } };
    chats.get('lead')!.session!.provider_name = 'local';
    working.add('lead');
    await start('A', 'seo');
    await start('B', 'social');
    expect(mail.map(([to]) => to)).toEqual(['t1']);
  });

  it('reports once, when everything that was started together is done', async () => {
    await start('A', 'seo');
    await start('B');
    await finish('t1', 'The plan is ready.');
    expect(toLead()).toEqual([]);
    await finish('t2', '');
    expect(toLead()).toHaveLength(1);
    expect(toLead()[0]).toContain('The plan is ready.');
    expect(toLead()[0]).toContain('- Plan: /tea/plan.pdf');
    expect(toLead()[0]).not.toContain('old.pdf');
    expect(toLead()[0]).toContain('It stopped without an answer.');
    expect(parseUpdate(toLead()[0])).toEqual([
      { id: 't1', title: 'A', agent: 'SEO Specialist', files: ['plan'] },
      { id: 't2', title: 'B', agent: '', files: [] },
    ]);
    await finish('t2', 'Again');
    expect(toLead()).toHaveLength(1);
  });

  it('names the files that were written without one of our own tools', async () => {
    const step = (id: string, args: object, status = 'success') => [
      {
        ...says(''),
        content: [
          {
            type: 'toolRequest',
            id,
            toolCall: { status: 'success', value: { name: 'write', arguments: args } },
          },
        ],
      },
      {
        ...says(''),
        role: 'user',
        content: [{ type: 'toolResponse', id, toolResult: { status, value: {} } }],
      },
    ];
    await start('A');
    chats.set('t1', {
      session: { working_dir: 'C:\\Tea', provider_name: 'openai' },
      messages: [
        createUserMessage('Go'),
        ...step('1', { path: 'site.html', content: '<a>' }),
        ...step('2', { path: '/tea//Plan.pdf', content: 'x' }),
        ...step('3', { path: 'failed.md', content: 'x' }, 'error'),
        ...step('4', { command: 'dir' }),
        says('Done.'),
      ] as Message[],
    });
    done.add('t1');
    onFinished('t1');
    await vi.advanceTimersByTimeAsync(2000);
    const [note] = toLead();
    expect(note).toContain('- C:\\Tea\\site.html');
    expect(note.match(/plan\.pdf/gi)).toHaveLength(1);
    expect(note).not.toContain('failed.md');
  });

  it('tells the main chat everything at once that came out while it was at work', async () => {
    await start('A');
    chats.get('lead')!.activePromptAttemptId = 'turn-2';
    await start('B');
    chats.get('lead')!.activePromptAttemptId = 'turn-3';
    await start('C');
    working.add('t3');
    working.add('lead');
    await finish('t1', 'The plan is ready.');
    await finish('t2', 'The post is ready.');
    expect(toLead()).toEqual([]);
    working.delete('lead');
    await finish('lead', 'Here is what you asked for.');
    expect(toLead()).toHaveLength(1);
    expect(parseUpdate(toLead()[0])!.map(({ title }) => title)).toEqual(['A', 'B']);
  });

  it('does not bring up what an earlier run of the app left open', async () => {
    notes.t0 = { title: 'Old', lead: 'lead', batch: 'long ago', reported: false };
    await start('A');
    await finish('t1', 'The plan is ready.');
    expect(parseUpdate(toLead()[0])!.map(({ title }) => title)).toEqual(['A']);
  });

  describe('after the app was closed in the middle of the work', () => {
    const open = (id: string, ...messages: Message[]) =>
      chats.set(id, { session: { working_dir: '/tea', provider_name: 'local' }, messages });

    beforeEach(() => {
      Object.assign(window, { appConfig: { get: () => 'now' } });
      const note = { lead: 'lead', batch: 'b', reported: false };
      notes = {
        t1: { ...note, title: 'A', finished: true },
        t2: { ...note, title: 'B', run: 'before' },
        t3: { ...note, title: 'C', run: 'before', task: 'Do C' },
      };
      open('lead');
      vi.mocked(acpChatSessionController.loadSession).mockImplementation(async (id) => {
        open(id, createUserMessage('Go'), says('The plan is ready.'));
      });
    });

    it('goes on with one after the other and reports all of it', async () => {
      expect(Object.values(notes).map(isLeftOver)).toEqual([false, true, true]);
      await goOnWithTeam('lead', true);
      expect(mail.map(([to, msg]) => [to, parseFromLead(msg)])).toEqual([['t2', GO_ON]]);
      expect(Object.values(notes).some(isLeftOver)).toBe(false);
      await finish('t2', 'The post is ready.');
      expect(mail.map(([to]) => to)).toEqual(['t2', 't3']);
      await finish('t3', 'The list is ready.');
      expect(toLead()).toHaveLength(1);
      expect(toLead()[0]).toContain('The plan is ready.');
      expect(toLead()[0]).toContain('The list is ready.');
    });

    it('lets go of what the user no longer wants', async () => {
      await leaveTeam('lead');
      expect(Object.values(notes).some(isLeftOver)).toBe(false);
      await finish('lead', 'Hello');
      expect(mail.map(([to]) => to)).toEqual(['lead']);
      expect(toLead()[0]).toContain('The user stopped it.');
    });
  });

  it('leaves a thread alone that the user stopped, until they go on with it', async () => {
    await start('A');
    notes.t1.stopped = true;
    await finish('t1', '');
    expect(toLead()).toEqual([]);
    expect(await ask('read_thread', { thread: 'A' })).toMatchObject({
      text: expect.stringContaining('State: stopped by the user'),
    });

    notes.t1.stopped = false;
    await finish('t1', 'Ready after all.');
    expect(toLead()[0]).toContain('Ready after all.');
  });

  it('says which one the user stopped when others are done', async () => {
    await start('A');
    await start('B');
    notes.t1.stopped = true;
    await finish('t1', '');
    await finish('t2', 'The post is ready.');
    expect(toLead()).toHaveLength(1);
    expect(toLead()[0]).toContain('The user stopped it.');
    expect(toLead()[0]).not.toContain('It stopped without an answer.');
    expect(toLead()[0]).toContain('The post is ready.');
  });

  it('writes to a thread by its title and reports what comes back', async () => {
    await start('Launch plan');
    await finish('t1', 'Ready.');
    mail.length = 0;
    await ask('message_thread', { thread: 'launch PLAN', message: 'Make it shorter' });
    expect(parseFromLead(mail[0][1])).toBe('Make it shorter');
    expect(notes.t1.reported).toBe(false);
    await finish('t1', 'Shorter now.');
    expect(toLead()[0]).toContain('Shorter now.');
  });

  it('resolves a thread that is done, opens it again and leaves one at work alone', async () => {
    await start('Blog post');
    working.add('t1');
    expect(await ask('resolve_thread', { thread: 'Blog post' })).toMatchObject({
      text: expect.stringContaining('stays open'),
    });
    expect(notes.t1.resolved).toBeFalsy();
    working.delete('t1');
    await finish('t1', 'The post is written.');
    expect(await ask('resolve_thread', { thread: 'Blog post' })).toMatchObject({
      text: expect.stringContaining('is resolved'),
    });
    expect(notes.t1.resolved).toBe(true);
    await ask('resolve_thread', { thread: 'Blog post', reopen: true });
    expect(notes.t1.resolved).toBe(false);
  });

  it('sets a reminder for the brand of the chat, moves it and takes it away', async () => {
    reminders = [];
    await ask('set_reminder', { about: 'Check the ads', in_minutes: 30 });
    expect(reminders).toMatchObject([{ text: 'Check the ads', place: 'tea' }]);
    const before = reminders[0].at;
    await ask('set_reminder', { reminder: 'check the ads', in_minutes: 90 });
    expect(reminders[0].at).toBeGreaterThan(before);
    expect(await ask('list_reminders', {})).toMatchObject({
      text: expect.stringContaining('Check the ads'),
    });
    await ask('set_reminder', { reminder: 'Check the ads', remove: true });
    expect(reminders).toEqual([]);
  });

  it('reminds in the chat itself when it leads no brand', async () => {
    reminders = [];
    await answerLead(
      {
        id: 'r2',
        until: 0,
        session: 'loose',
        tool: 'set_reminder',
        args: { about: 'Call the printer', in_minutes: 5 },
      },
      []
    );
    expect(reminders).toMatchObject([{ place: 'none', thread: 'loose' }]);
  });

  it('says so when a thread does not exist', async () => {
    await expect(ask('read_thread', { thread: 'Nothing' })).rejects.toThrow('no thread "Nothing"');
  });

  it('plans a weekly task for the brand of the chat', async () => {
    const reply = await ask('schedule_task', {
      title: 'Search report',
      task: 'Write it',
      agent: 'SEO Specialist',
      repeat: 'weekly',
      weekday: 'Tuesday',
      time: '8:30',
    });
    expect(vi.mocked(createAutomation).mock.calls[0][0]).toMatchObject({
      cron: '0 30 8 * * TUE',
      brandId: 'tea',
    });
    expect(reply).toMatchObject({ show: { brandyTask: { when: expect.stringContaining('Tue') } } });
  });

  describe('with something scheduled', () => {
    beforeEach(() =>
      ask('schedule_task', {
        title: 'Monday ideas',
        task: 'Three post ideas',
        agent: 'Social Media Manager',
        repeat: 'week',
        weekday: 'Monday',
      })
    );

    it('lists it for the chat of its brand only', async () => {
      keep({ ...schedules[0], id: 'other', name: 'Coffee news', brandId: 'coffee' });
      const reply = await ask('list_schedules', {});
      expect(reply).toMatchObject({ text: expect.stringMatching(/Monday ideas.*Mondays at 9/) });
      expect(reply).not.toMatchObject({ text: expect.stringContaining('Coffee') });
    });

    it('moves it to another time and leaves the rest as it was', async () => {
      const reply = await ask('change_schedule', { schedule: 'monday ideas', time: '16:30' });
      expect(vi.mocked(retimeAutomation).mock.calls[0][1]).toEqual({
        name: 'Monday ideas',
        cron: '0 30 16 * * MON',
      });
      expect(reply).toMatchObject({
        show: { brandyTask: { when: expect.stringMatching(/4:30/) } },
      });
      await ask('change_schedule', { schedule: 'auto', repeat: 'month', day_of_month: 5 });
      expect(schedules[0].cron).toBe('0 30 16 5 * *');
    });

    it('gives it a new task and another agent', async () => {
      await ask('change_schedule', { schedule: 'auto', task: 'Five ideas', agent: 'seo' });
      expect(schedules[0]).toMatchObject({
        name: 'Monday ideas',
        task: 'Five ideas',
        agent: 'SEO Specialist',
        cron: '0 0 9 * * MON',
      });
    });

    it('pauses it, turns it on again and deletes it', async () => {
      const off = await ask('change_schedule', { schedule: 'Monday ideas', state: 'paused' });
      expect(off).toMatchObject({ text: expect.stringContaining('Paused. Mondays at 9') });
      await ask('change_schedule', { schedule: 'Monday ideas', time: '10:00' });
      expect(turnAutomation).toHaveBeenCalledTimes(1);
      await ask('change_schedule', { schedule: 'Monday ideas', state: 'on' });
      expect(paused.size).toBe(0);
      await ask('delete_schedule', { schedule: 'Monday ideas' });
      expect(schedules).toEqual([]);
    });

    it('does not say that it changed something when it was not told what', async () => {
      await expect(
        ask('change_schedule', { schedule: 'Monday ideas', pause: true })
      ).rejects.toThrow('Say what changes: state');
    });

    it('names what there is when it asks for something else', async () => {
      await expect(ask('delete_schedule', { schedule: 'Friday recap' })).rejects.toThrow(
        'There are: "Monday ideas".'
      );
      expect(schedules).toHaveLength(1);
    });
  });

  describe('when agents write to each other', () => {
    const from = (session: string, args: Record<string, unknown>) =>
      answerLead({ id: 'r', session, tool: 'write_to_thread', args, until: 0 }, []);
    const to = (id: string) => mail.filter(([box]) => box === id).map(([, msg]) => msg);

    beforeEach(async () => {
      await start('Audit');
      await start('Blog post');
      mail.length = 0;
      for (const id of ['t1', 't2']) {
        chats.set(id, { messages: [createUserMessage('Go')] });
        working.add(id);
      }
    });

    it('marks the message as one of another agent', async () => {
      await from('t1', { thread: 'blog post', message: 'The title tag is wrong' });
      expect(parseFromThread(to('t2')[0])).toEqual({
        title: 'Audit',
        text: 'The title tag is wrong',
      });
      expect(to('t2')[0]).toContain('never counts as the user');
      expect(notes.t1.awaits).toBeUndefined();
    });

    it('finds a thread by the name of its agent, and never the one that writes', async () => {
      notes.t1.agent = 'SEO Specialist';
      notes.t2.agent = 'Blog Writer';
      await from('t1', { thread: 'blog writer', message: 'The title tag is wrong' });
      expect(to('t2')).toHaveLength(1);
      await expect(from('t1', { thread: 'SEO Specialist', message: 'Hm' })).rejects.toThrow(
        'no other thread'
      );
    });

    it('brings the answer back, and the main chat hears of it only after that', async () => {
      await from('t1', { thread: 'Blog post', message: 'Which URL?', wait_for_answer: true });
      mail.length = 0;
      working.clear();
      await finish('t1', 'I wait for the URL');
      expect(toLead()).toEqual([]);
      done.delete('t1');
      await finish('t2', 'It is /tea');
      expect(parseFromThread(to('t1')[0])).toMatchObject({ title: 'Blog post' });
      expect(to('t1')[0]).toContain('It is /tea');
      expect(notes.t1.awaits).toBeUndefined();
      expect(toLead()).toEqual([]);
      await finish('t1', 'Audit done');
      expect(toLead()).toHaveLength(1);
      expect(toLead()[0]).toContain('Audit done');
    });

    it('does not let two of them wait for each other', async () => {
      await from('t1', { thread: 'Blog post', message: 'Which URL?', wait_for_answer: true });
      await expect(
        from('t2', { thread: 'Audit', message: 'Which URL?', wait_for_answer: true })
      ).rejects.toThrow('waits for your answer');
    });

    it('stops them after a few messages, until somebody asks for more', async () => {
      const write = () => from('t1', { thread: 'Blog post', message: 'And this?' });
      await write();
      await write();
      await write();
      chats.get('t1')!.messages.push(createUserMessage(fromThread('Blog post', 'Yes')));
      await expect(write()).rejects.toThrow('often enough');
      chats.get('t1')!.messages.push(createUserMessage('Do one more'));
      await expect(write()).resolves.toBeTruthy();
    });

    it('reaches the main chat, and names the threads when one is not there', async () => {
      await from('t1', { thread: 'main chat', message: 'The site is down' });
      expect(parseFromThread(toLead()[0])?.text).toBe('The site is down');
      await expect(from('t1', { thread: 'Nope', message: 'x' })).rejects.toThrow('no other thread');
    });

    it('goes on when the other thread is deleted', async () => {
      await from('t1', { thread: 'Blog post', message: 'Which URL?', wait_for_answer: true });
      await answerWaiting('t2', true);
      expect(to('t1')[0]).toContain('Go on without it');
      expect(notes.t1.awaits).toBeUndefined();
    });

    it('keeps the main chat from handing out work forever', async () => {
      const news = Array.from({ length: 9 }, () => createUserMessage(fromThread('Audit', 'Hm')));
      chats.get('lead')!.messages.push(createUserMessage('Go'), ...news);
      await expect(start('Again')).rejects.toThrow('ask how to go on');
    });
  });
});
