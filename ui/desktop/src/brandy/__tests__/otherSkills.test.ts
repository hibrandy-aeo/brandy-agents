import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { OtherSkills } from '../otherSkills';

let root: string;
let home: string;
let ours: string;
let others: OtherSkills;

const skill = (dir: string, name: string, header = `name: ${name}`) => {
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  fs.writeFileSync(path.join(dir, name, 'SKILL.md'), `---\n${header}\ndescription: x\n---\nDo it.`);
};
/** The way the engine writes it, between the other parts of its instructions. */
const prompt = (...skills: [name: string, description: string][]) =>
  `You are Brandy.\n\n# Additional Instructions:\n\n# Skills\n\nYou have these skills at your disposal. Load one when it can help with the task or when the user asks for it:${skills
    .map(([name, description]) => `\n- ${name}: ${description}`)
    .join('')}\n\n## memory\n\n- Never share passwords.`;

const leaveOut = async (text: string) =>
  JSON.parse(await others.leaveOut(JSON.stringify({ text }))).text;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-skills-'));
  home = path.join(root, 'home');
  ours = path.join(root, 'data', 'config', 'skills');
  others = new OtherSkills(
    home,
    [ours, path.join(root, 'data', '.agents', 'plugins')],
    path.join(root, 'data', 'config')
  );
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

it('leaves out the skills of other AI tools and keeps every other word', async () => {
  skill(path.join(home, '.agents', 'skills'), 'a11y-audit');
  skill(path.join(home, '.agents', 'skills', 'design'), 'zebra');
  skill(path.join(home, '.claude', 'skills'), 'folder', `name: "quoted name"\r`);
  skill(path.join(home, '.config', 'agents', 'skills'), 'last');
  skill(ours, 'friday-report');

  const text = await leaveOut(
    prompt(
      ['a11y-audit', 'Checks a page.\nUse it when:\nasked'],
      ['friday-report', 'Use when I ask for my Friday report.'],
      ['last', 'One'],
      ['project-skill', 'From the folder of this job.'],
      ['quoted name', 'Two'],
      ['zebra', 'Three\nand a second line']
    )
  );
  expect(text).toBe(
    prompt(
      ['friday-report', 'Use when I ask for my Friday report.'],
      ['project-skill', 'From the folder of this job.']
    )
  );
});

it('keeps a skill that the user also has here', async () => {
  skill(path.join(home, '.agents', 'skills'), 'seo-audit');
  skill(path.join(home, '.agents', 'skills'), 'copy');
  const text = prompt(['copy', 'From a plugin.'], ['seo-audit', 'Finds problems.']);
  expect(await leaveOut(text)).toBe(prompt());

  skill(ours, 'seo-audit');
  skill(path.join(root, 'data', '.agents', 'plugins', 'writers', 'skills'), 'copy');
  expect(await leaveOut(text)).toBe(text);
});

it('keeps one that the user wants agents to pick', async () => {
  skill(path.join(home, '.agents', 'skills'), 'brand-voice');
  skill(path.join(home, '.agents', 'skills'), 'deploy');
  const text = prompt(['brand-voice', 'How we write.'], ['deploy', 'Ships it.']);
  others.want('brand-voice', true);
  expect(await leaveOut(text)).toBe(prompt(['brand-voice', 'How we write.']));
  expect(await others.list()).toEqual({ 'brand-voice': true, deploy: false });

  others.want('brand-voice', false);
  expect(await leaveOut(text)).toBe(prompt());
});

it('changes nothing when there are no other tools, or no list', async () => {
  const text = prompt(['friday-report', 'Use on Friday.']);
  expect(await leaveOut(text)).toBe(text);
  skill(path.join(home, '.agents', 'skills'), 'memory');
  expect(await leaveOut('A chat.\n- memory: keep this')).toBe('A chat.\n- memory: keep this');
});

it('follows links and survives one that goes in a circle', async () => {
  const elsewhere = path.join(root, 'elsewhere');
  skill(elsewhere, 'linked');
  const folder = path.join(home, '.claude', 'skills');
  fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync(elsewhere, path.join(folder, 'link'), 'junction');
  fs.symlinkSync(folder, path.join(elsewhere, 'back'), 'junction');
  expect(await leaveOut(prompt(['linked', 'One']))).toBe(prompt());
});

it('finds the list wherever a service wants it', async () => {
  skill(path.join(home, '.agents', 'skills'), 'deploy');
  const text = prompt(['deploy', 'Ships it.'], ['friday-report', 'Use on Friday.']);
  const shorter = prompt(['friday-report', 'Use on Friday.']);
  const requests = (words: string) => [
    {
      system: [{ type: 'text', text: words, cache_control: { type: 'ephemeral' } }],
      max_tokens: 1,
    },
    { systemInstruction: { parts: [{ text: words }] }, contents: [] },
    { instructions: words, input: [{ role: 'user', content: '\n- deploy: now' }] },
  ];
  for (const [index, request] of requests(text).entries()) {
    expect(JSON.parse(await others.leaveOut(JSON.stringify(request)))).toEqual(
      requests(shorter)[index]
    );
  }
});
