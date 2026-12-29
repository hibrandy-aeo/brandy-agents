import type { Workflow } from './types';

/** A workflow as the file people share. It holds no ids and nothing about its owner. */
export function exportableWorkflow({ name, description, category, inputs, steps }: Workflow) {
  return JSON.stringify(
    {
      brandyWorkflow: 1,
      name,
      description,
      category,
      inputs,
      steps: steps.map(({ title, agent, task, approve }) => ({ title, agent, task, approve })),
    },
    null,
    2
  );
}
