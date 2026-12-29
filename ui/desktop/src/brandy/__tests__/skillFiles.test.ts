import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SkillFiles } from '../skillFiles';

let root: string;
let config: string;
let skills: SkillFiles;

/** A zip like the ones that Windows, macOS and other apps write. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const content = Buffer.from(text);
    const packed = deflateRawSync(content);
    const sizes = Buffer.alloc(12);
    sizes.writeUInt32LE(crc32(content), 0);
    sizes.writeUInt32LE(packed.length, 4);
    sizes.writeUInt32LE(content.length, 8);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    sizes.copy(local, 14);
    local.writeUInt16LE(Buffer.byteLength(name), 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    sizes.copy(entry, 16);
    entry.writeUInt16LE(Buffer.byteLength(name), 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), packed);
    entries.push(entry, Buffer.from(name));
    offset += 30 + Buffer.byteLength(name) + packed.length;
  }
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const put = (name: string, content: string | Buffer) => {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
};
const read = (file: string) => fs.readFileSync(path.join(config, 'skills', file), 'utf8');
const SKILL =
  '---\nname: Friday Report\ndescription: Use on Fridays.\nlicense: MIT\n---\n\n1. Count.';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-skills-'));
  config = path.join(root, 'config');
  skills = new SkillFiles(path.join(root, 'data'), config);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('uploading a skill', () => {
  it('takes one text file, and says when it does not tell when to use it', () => {
    const [ready] = skills.inspect([put('friday.md', SKILL)]);
    expect(ready).toMatchObject({ name: 'friday-report', description: 'Use on Fridays.' });
    const [plain] = skills.inspect([put('Our tone.md', '# Tone\n\nShort words.')]);
    expect(plain).toMatchObject({ name: 'our-tone', description: '', files: 0, taken: false });
    expect(skills.add([{ id: plain.id, description: 'Use for "texts".' }])).toEqual(['our-tone']);
    expect(read('our-tone/SKILL.md')).toBe(
      '---\nname: "our-tone"\ndescription: "Use for \\"texts\\"."\n---\n\n# Tone\n\nShort words.\n'
    );
  });

  it('takes a zip with several skills and the files that belong to them', () => {
    const file = put(
      'pack.skill',
      zip({
        'pack/friday/SKILL.md': SKILL,
        'pack/friday/scripts/count.py': 'print(1)',
        'pack/friday/words.txt': 'a',
        '__MACOSX/pack/SKILL.md': 'x',
        'pack/monday/skill.md': '---\nname: monday\ndescription: Use on Mondays.\n---\nPlan.',
      })
    );
    const found = skills.inspect([file]);
    expect(found.map(({ name, files, programs }) => [name, files, programs])).toEqual([
      ['friday-report', 2, 1],
      ['monday', 0, 0],
    ]);
    skills.add(found);
    expect(read('friday-report/scripts/count.py')).toBe('print(1)');
    expect(read('monday/SKILL.md')).toContain('Plan.');
  });

  it('replaces a skill as a whole, and only when asked', () => {
    put('config/skills/friday-report/SKILL.md', 'mine');
    put('config/skills/friday-report/old.txt', 'old');
    const [found] = skills.inspect([put('friday.md', SKILL)]);
    expect(found.taken).toBe(true);
    expect(read('friday-report/SKILL.md')).toBe('mine');
    expect(() => skills.add([{ id: found.id, description: ' ' }])).toThrow('needed');
    expect(read('friday-report/old.txt')).toBe('old');
    skills.add([found]);
    expect(read('friday-report/SKILL.md')).toContain('1. Count.');
    expect(fs.readdirSync(path.join(config, 'skills'))).toEqual(['friday-report']);
    expect(fs.existsSync(path.join(config, 'skills/friday-report/old.txt'))).toBe(false);
  });

  it('never writes outside its own folder', () => {
    const file = put('bad.zip', zip({ '../../escaped.txt': 'x', 'a/SKILL.md': SKILL }));
    expect(skills.inspect([file])).toHaveLength(1);
    expect(fs.existsSync(path.join(root, 'data/escaped.txt'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'data/skill-uploads/escaped.txt'))).toBe(false);
  });

  it('explains what is wrong with a file it cannot use', () => {
    expect(() => skills.inspect([put('photo.png', 'x')])).toThrow('.md, .zip or .skill');
    expect(() => skills.inspect([put('a.zip', 'not a zip')])).toThrow('damaged');
    expect(() => skills.inspect([put('b.zip', zip({ 'readme.md': 'x' }))])).toThrow(
      'b.zip has no file named SKILL.md'
    );
  });
});
