// The tools with which the main chat of a brand leads the other agents. The app does the work: every
// call leaves a file for it and waits for the answer beside it.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { jobOf } from './job.js';

const LOOK_EVERY_MS = 100;
const PATIENCE_MS = 60_000;
const NO_ANSWER = 'The app did not answer. Try it once more. If that fails too, do the work yourself in this chat.';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function ask(configDir, tool, args, meta, patience = PATIENCE_MS) {
  const dir = path.join(configDir, 'brandy', 'requests');
  const id = randomUUID();
  const file = path.join(dir, `${id}.json`);
  const answer = path.join(dir, `${id}.answer`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify({ id, session: jobOf(meta), tool, args, until: Date.now() + patience }));
  renameSync(`${file}.tmp`, file);
  try {
    for (const end = Date.now() + patience; Date.now() < end; await wait(LOOK_EVERY_MS)) {
      let text;
      try {
        text = readFileSync(answer, 'utf8');
      } catch {
        continue;
      }
      const { problem, text: said, show } = JSON.parse(text);
      if (problem) throw new Error(problem);
      return { text: said, show };
    }
    throw new Error(NO_ANSWER);
  } finally {
    rmSync(file, { force: true });
    rmSync(answer, { force: true });
  }
}

const text = (description, more) => ({ type: 'string', description, ...more });
const tool = (name, description, properties, required) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required },
});

const WHEN = {
  repeat: text('How often', { enum: ['day', 'weekday', 'week', 'month'] }),
  time: text('The time of day on this computer in 24 hours, such as "09:00"'),
  weekday: text('For every week: the day, such as "Monday"'),
  day_of_month: { type: 'number', description: 'For every month: the day, from 1 to 28' },
};
const SCHEDULE = text('The title or the id of the schedule');

const TOOLS = [
  tool(
    'start_thread',
    'Gives one piece of work to an agent of the team, in a thread of its own that the user can open and follow. Use it for everything that makes something or takes more than a minute. One thread takes all results that belong together. Start several in the same answer when they do not need each other: they run side by side. The result comes back to this chat by itself, so never wait for it or ask for it. The agent does not see this chat.',
    {
      title: text('What the thread makes, in three to six words, such as "Plan October blog posts"'),
      agent: text('The agent that does it, by its name from the list of the team, such as "Email Marketer". Write "Brandy" for work that fits nobody.'),
      task: text('Everything the agent needs: the goal, the audience, facts and links the user gave, the names of files to use, and the exact result to deliver.'),
    },
    ['title', 'agent', 'task'],
  ),
  tool(
    'message_thread',
    'Sends a message to a thread that already exists, for a change, more details or the next step. The agent there still knows its work. Its answer comes back to this chat by itself.',
    { thread: text('The title of the thread or the name of its agent'), message: text('What the agent should do or know') },
    ['thread', 'message'],
  ),
  tool('list_threads', 'Shows the newest threads of this brand with their state.', {}, []),
  tool(
    'read_thread',
    'Reads the last answer of a thread and the files it made. Use it when the user asks about work that you do not know.',
    { thread: text('The id or the title of the thread') },
    ['thread'],
  ),
  tool(
    'schedule_task',
    'Lets an agent do a task again and again at a set time. Each time it runs, the result shows up as a thread. Use it when the user wants something every day, week or month.',
    {
      title: text('A short name, such as "Monday ranking check"'),
      task: text('Everything the agent needs each time, because it does not see this chat'),
      agent: text('The agent that does it, by its name from the list of the team. Write "Brandy" for work that fits nobody.'),
      ...WHEN,
    },
    ['title', 'task', 'repeat'],
  ),
  tool('list_schedules', 'Shows what is scheduled for this brand: when it runs, if it is paused, and the task.', {}, []),
  tool(
    'change_schedule',
    'Changes something that is scheduled: when it runs, its name, its task or its agent. It can also pause it and turn it on again. Give only what changes.',
    {
      schedule: SCHEDULE,
      state: text('To pause it or turn it on again', { enum: ['on', 'paused'] }),
      ...WHEN,
      title: text('A new name'),
      task: text('The new task in full, because it replaces the old one'),
      agent: text('The agent that does it from now on'),
    },
    ['schedule'],
  ),
  tool('delete_schedule', 'Deletes something that is scheduled, for good. Only when the user asks for that. To stop it for a while, pause it with change_schedule.', { schedule: SCHEDULE }, ['schedule']),
];

/** For the agents in the threads. The main chat has more than this. */
export const WRITE_TO_THREAD = {
  ...tool(
    'write_to_thread',
    'Writes to the agent of another thread, or to the main chat. Only when your work depends on theirs, or theirs on yours: to ask for a fact or a file they have, or to tell them something that changes their work. Not for greetings, thanks or progress. Your own result reaches the main chat by itself.',
    {
      thread: text('The title of the thread, the name of its agent, or "main chat"'),
      message: text('What they should do or know, with everything they need, because they do not see your thread'),
      wait_for_answer: { type: 'boolean', description: 'True when you can not go on without the answer. Then end your turn after this call: the answer comes as a new message.' },
    },
    ['thread', 'message'],
  ),
  run: (args, meta) => ask(process.env.BRANDY_CONFIG_DIR, 'write_to_thread', args, meta),
};

export const threadsServer = (configDir, patience) => ({
  name: 'threads',
  title: 'Threads',
  version: '0.5.0',
  instructions: 'Lead the team with threads__start_thread. Results come back to this chat by themselves.',
  tools: TOOLS.map((item) => ({ ...item, run: (args, meta) => ask(configDir, item.name, args, meta, patience) })),
});
