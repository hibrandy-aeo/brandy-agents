import fs from 'node:fs';
import path from 'node:path';

export interface NewSource {
  kind: 'agent' | 'skill';
  title: string;
  description: string;
  content: string;
}

export function slugify(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
}

/** Writes a new agent or skill file in the app's config folder and returns its name. */
export function createSource(configDir: string, source: NewSource): string {
  const { kind, title, description, content } = source;
  if (kind !== 'agent' && kind !== 'skill') throw new Error('Unknown type.');
  if (![title, description, content].every((v) => typeof v === 'string' && v.trim())) {
    throw new Error('Name, description and instructions are all needed.');
  }

  const slug = slugify(title);
  if (!slug) throw new Error('Use letters or numbers in the name.');
  const file =
    kind === 'agent'
      ? path.join(configDir, 'agents', `${slug}.md`)
      : path.join(configDir, 'skills', slug, 'SKILL.md');
  if (fs.existsSync(file))
    throw new Error(
      `You already have ${kind === 'agent' ? 'an agent' : 'a skill'} with this name.`
    );

  // The backend splits the file on "---", so the header must not contain it.
  const oneLine = (text: string) =>
    JSON.stringify(text.trim().replace(/\s+/g, ' ').replace(/-{3,}/g, '-'));
  const name = kind === 'agent' ? title : slug;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    `---\nname: ${oneLine(name)}\ndescription: ${oneLine(description)}\n---\n\n${content.trim()}\n`,
    { flag: 'wx' }
  );
  return name.trim();
}
