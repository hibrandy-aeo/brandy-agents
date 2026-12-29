// Checks the skills in this folder: node skills/check.mjs
// It finds simple mistakes and hidden text. A person still reads every skill before it is added.
import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? import.meta.dirname;
const taken = new Set(readdirSync(join(import.meta.dirname, '../brandy/seed/skills')));
const problems = [];

const folders = readdirSync(root).filter((name) => lstatSync(join(root, name)).isDirectory());
for (const folder of folders) {
  const say = (text) => problems.push(`skills/${folder}: ${text}`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(folder) || folder.length > 40) say('use small letters, numbers and single hyphens for the name, up to 40 characters');
  if (taken.has(folder)) say('the app already has a skill with this name');
  const files = readdirSync(join(root, folder));
  if (files.length !== 1 || files[0] !== 'SKILL.md') { say('there must be one file, SKILL.md, and nothing else'); continue; }
  const file = join(root, folder, 'SKILL.md');
  if (!lstatSync(file).isFile()) { say('SKILL.md must be a normal file'); continue; }
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const [, head, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  if (!head) { say('start the file with name, description and author between two lines of ---'); continue; }
  const field = (name) => head.match(new RegExp(`^${name}: *"?(.*?)"? *$`, 'm'))?.[1] ?? '';
  if (field('name') !== folder) say(`name must be "${folder}", like the folder`);
  if (field('description').length < 20 || field('description').length > 300) say('description must say when to use the skill, in 20 to 300 characters');
  if (!field('author')) say('author is missing');
  if (!/^1\. /m.test(body)) say('write the steps as a numbered list');
  if (body.length > 6000) say('too long, keep it under 6,000 characters');
  if (/<!--|<script|data:[a-z]+\/|[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u{E0000}-\u{E007F}]/iu.test(text)) say('hidden text or code is not allowed');
  if (/^\s*(```|~~~)/m.test(body)) say('code blocks are not allowed, describe the step in words');
  for (const link of text.match(/https?:\/\/[^\s)"'>]+/g) ?? []) console.log(`Look at this link: skills/${folder}: ${link}`);
}

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${folders.length} ${folders.length === 1 ? 'skill is' : 'skills are'} fine`);
