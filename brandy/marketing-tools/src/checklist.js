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
  run({ steps, done }) {
    const all = stepsOf(steps);
    if (all.length === 0) throw new Error('"steps" is empty.');
    const next = all[Math.max(0, Math.round(Number(done) || 0))];
    return next
      ? `The user sees the list. Now: ${next}. When you start the next step, call this with one more done in one go with its first tool, not on its own.`
      : 'The user sees that every step is done. Give your answer now.';
  },
};
