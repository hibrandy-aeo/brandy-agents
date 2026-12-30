import { getWorkflow, saveWorkflow } from '../workflows/store';
import type { Workflow } from '../workflows/types';
import { listSkills, saveSkill, type SkillDraft } from '../skills/skills';
import pack from './pack.json';

type PackWorkflow = Omit<Workflow, 'builtIn' | 'steps'> & {
  steps: Omit<Workflow['steps'][number], 'id'>[];
};
const WORKFLOWS = pack.workflows as PackWorkflow[];
const TEMPLATES: SkillDraft[] = pack.skills;

/** Such as "6 more workflows and 6 templates". */
export const IN_THE_PACK = `${WORKFLOWS.length} more workflows and ${TEMPLATES.length} templates`;

export const hasPack = (workflows: Workflow[]) =>
  WORKFLOWS.some(({ id }) => workflows.some((workflow) => workflow.id === id));

/** Adds what is missing. What people changed since stays as it is. */
export async function addPack(): Promise<void> {
  for (const workflow of WORKFLOWS) {
    if (await getWorkflow(workflow.id)) continue;
    await saveWorkflow({
      ...workflow,
      builtIn: false,
      steps: workflow.steps.map((step, index) => ({ ...step, id: `${workflow.id}-${index + 1}` })),
    });
  }
  const there = new Set((await listSkills()).map(({ name }) => name));
  for (const template of TEMPLATES) if (!there.has(template.name)) await saveSkill(template);
}
