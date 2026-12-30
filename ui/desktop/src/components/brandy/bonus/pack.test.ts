import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSource, slugify } from '../../../brandy/sources';
import type { MarketingAgent } from '../agents';
import { isOurs } from '../skills/skills';
import { describeCron } from '../workflows/automations';
import {
  automationRecipe,
  buildStepMessages,
  inputKeysUsed,
  parseStepMessage,
  parseWorkflow,
} from '../workflows/compile';
import { exportableWorkflow } from '../workflows/files';
import { BUILT_IN_WORKFLOWS } from '../workflows/library';
import { CATEGORIES, type Workflow } from '../workflows/types';

const PACK = JSON.parse(fs.readFileSync(path.join(__dirname, 'pack.json'), 'utf8'));
const SEED = path.resolve(__dirname, '../../../../../../brandy/seed');
const TOOLS =
  fs.readFileSync(path.join(SEED, '../marketing-tools/src/tools.js'), 'utf8') +
  fs.readFileSync(path.join(SEED, '../marketing-tools/src/studio/tools.js'), 'utf8');
const AGENTS = fs.readdirSync(path.join(SEED, 'agents')).map((file) => {
  const [, head, ...body] = fs.readFileSync(path.join(SEED, 'agents', file), 'utf8').split('---\n');
  return {
    name: /name: "(.+)"/.exec(head)![1],
    path: file,
    description: '',
    instructions: body.join('---\n').trim(),
  } as MarketingAgent;
});
const NAMES = AGENTS.map(({ name }) => name);

describe('bonus pack workflows', () => {
  it('adds nothing that is there already', () => {
    const names = [...BUILT_IN_WORKFLOWS, ...PACK.workflows].map((w: Workflow) => w.name);
    const ids = [...BUILT_IN_WORKFLOWS, ...PACK.workflows].map((w: Workflow) => w.id);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(PACK.workflows as Workflow[])('$name comes through whole and runs', (raw) => {
    const read = parseWorkflow(raw, NAMES);
    // Nothing is cut, renamed or given to another agent on the way in.
    expect(read).toMatchObject({
      name: raw.name,
      description: raw.description,
      category: raw.category,
      inputs: raw.inputs,
      steps: raw.steps,
    });
    expect(CATEGORIES).toContain(raw.category);
    expect([...inputKeysUsed(raw)].sort()).toEqual(raw.inputs.map(({ key }) => key).sort());
    expect(raw.steps.at(-1)!.approve).toBe(false);
    if (raw.suggestedCron) expect(describeCron(raw.suggestedCron)).not.toBe(raw.suggestedCron);
    const saved: Workflow = { ...read, id: raw.id, builtIn: false };
    expect(parseWorkflow(JSON.parse(exportableWorkflow(saved)), NAMES).steps).toHaveLength(
      raw.steps.length
    );
    for (const values of [{}, Object.fromEntries(raw.inputs.map(({ key }) => [key, `<${key}>`]))]) {
      const messages = buildStepMessages(saved, values, AGENTS);
      messages.forEach((message, i) => {
        expect(message).not.toContain('{{');
        expect(parseStepMessage(message)).toMatchObject({
          number: i + 1,
          title: raw.steps[i].title,
        });
      });
      expect(automationRecipe(saved, values, AGENTS, true).prompt).toContain('Run the workflow');
    }
  });
});

describe('bonus pack templates', () => {
  it.each(
    PACK.skills as { name: string; title: string; description: string; instructions: string }[]
  )('$title is saved as a skill', ({ name, description, instructions }) => {
    expect(slugify(name)).toBe(name);
    expect(isOurs(name)).toBe(false);
    expect(description.length).toBeLessThan(90);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-'));
    createSource(dir, { kind: 'skill', title: name, description, content: instructions });
    const file = fs.readFileSync(path.join(dir, 'skills', name, 'SKILL.md'), 'utf8');
    expect(file).toContain(instructions);
    expect(() =>
      createSource(dir, { kind: 'skill', title: name, description, content: 'x' })
    ).toThrow();
  });
});

it('names only tools that exist and no prices', () => {
  const text = JSON.stringify(PACK);
  const used = new Set(
    text.match(/\b(?:make|read|site|page|ads|check|campaign|find|ai|search|ghost|brand)_[a-z_]+/g)
  );
  for (const tool of used) expect(TOOLS).toContain(`tool('${tool}'`);
  expect(text).not.toMatch(/—|\$\d/);
});
