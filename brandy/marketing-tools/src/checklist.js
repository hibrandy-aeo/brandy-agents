import { jobOf } from './job.js';

// The live list of steps that the user sees while an agent works. The app draws it from the call itself.

const stepText = (step) => String(step?.text ?? step?.title ?? step?.step ?? step ?? '').trim();

/** Small models send lists as text, or as objects. */
export function stepsOf(value) {
  if (Array.isArray(value)) return value.map(stepText).filter(Boolean);
  const text = String(value ?? '').trim();
  if (text.startsWith('[')) {
    try {
      return stepsOf(JSON.parse(text));
    } catch {
      // Not a list after all, so its lines are the steps.
    }
  }
  return text.split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
}

/** Steps the user sees, by job. Some models show the list once and then forget it. */
const open = new Map();
const TOOLS_PER_STEP = 2;
const MOST_REMINDERS = 3;
const JOB_IS_OVER_AFTER = 10 * 60_000;

/** A line for the answer of another tool, when the list stood still for a while. */
export function reminder(job, now = Date.now()) {
  const list = open.get(job);
  if (!list) return '';
  if (now - list.at > JOB_IS_OVER_AFTER) {
    open.delete(job);
    return '';
  }
  list.at = now;
  list.tools++;
  if (list.tools < TOOLS_PER_STEP || list.reminders >= MOST_REMINDERS) return '';
  list.tools = 0;
  list.reminders++;
  return `The user's list still shows "${list.step}" as the current step. If that is finished, call checklist with the right "done" in one go with your next tool.`;
}

export const checklist = {
  name: 'checklist',
  description:
    'Shows the user the steps of this job and which one you are on. For every job with three or more steps, call it in one go with the first tool of the first step, with done 0, and again with the same steps in one go with the first tool of each next step. On its own it costs the user a whole extra round. The app ticks off the last step when you answer.',
  inputSchema: {
    type: 'object',
    properties: {
      steps: { type: 'array', items: { type: 'string' }, description: 'Three to seven steps in order, the finished ones too, each in a few plain words such as "Read the website"' },
      done: { type: 'number', description: 'How many of them are finished, counted from the first' },
    },
    required: ['steps'],
  },
  run({ steps, done }, meta) {
    const all = stepsOf(steps);
    if (all.length === 0) throw new Error('"steps" is empty.');
    const next = all[Math.max(0, Math.round(Number(done) || 0))];
    const job = jobOf(meta);
    if (next && job) open.set(job, { step: next, tools: 0, reminders: 0, at: Date.now() });
    else open.delete(job);
    return next
      ? `The user sees the list. Now: ${next}. When you start the next step, call this with one more done in one go with its first tool, not on its own.`
      : 'The user sees that every step is done. Give your answer now.';
  },
};
