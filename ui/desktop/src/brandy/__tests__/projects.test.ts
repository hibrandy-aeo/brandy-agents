import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Brand, BrandStore, Project, ProjectStore } from '../api';
import { makeBackup, restoreBackup } from '../backup';
import { assertInFolders, brandFolders, listFiles, makeProjectFolder } from '../files';
import { openProjectOf, projectText } from '../projects';
import { applyRules, followLooks, removeBrandNotes } from '../rules';
import { readStore, writeStore } from '../store';

let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-projects-')));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const brand = (patch: Partial<Brand> = {}): Brand => ({
  id: 'tea',
  name: 'Fernleaf Tea',
  dir: path.join(root, 'tea'),
  website: 'fernleaf.test',
  about: 'Loose leaf tea',
  audience: '',
  voice: '',
  facts: '',
  createdAt: '',
  ...patch,
});
const project = (patch: Partial<Project> = {}): Project => ({
  id: 'spring',
  brand: 'tea',
  name: 'Spring launch',
  icon: 'folder',
  goal: 'Sell the first flush',
  instructions: 'Two posts a week.',
  dir: path.join(root, 'tea', 'Projects', 'Spring launch'),
  folders: [],
  pinned: false,
  createdAt: '',
  openedAt: '',
  ...patch,
});
const keep = (config: string, brands: Brand[], projects: Project[]) => {
  writeStore(config, 'brands', { current: brands[0]?.id ?? '', brands });
  writeStore(config, 'projects', { open: '', projects });
};

it('tells agents in the folder of a project about the brand and the project', () => {
  const config = path.join(root, 'config');
  keep(config, [brand()], [project({ folders: ['/photos'] })]);
  applyRules(config);
  const file = path.join(project().dir, '.goosehints');
  const text = fs.readFileSync(file, 'utf8');
  expect(text).toContain('Loose leaf tea');
  expect(text).toContain(`- ${brand().dir}`);
  expect(text).toContain('Sell the first flush');
  expect(text).toContain('Two posts a week.');
  expect(text).toContain('- /photos');
  expect(fs.readFileSync(path.join(brand().dir, '.goosehints'), 'utf8')).not.toContain('flush');
  removeBrandNotes(config);
  expect(fs.existsSync(file)).toBe(false);
});

it('works for a project without a brand', () => {
  expect(projectText(project({ goal: '', instructions: '' }))).toContain('Spring launch');
});

it('opens a project only while its brand is on screen', () => {
  const [tea, bikes] = [brand(), brand({ id: 'bikes' })];
  const store: ProjectStore = { open: 'spring', projects: [project()] };
  expect(openProjectOf(store, tea, [tea, bikes])?.id).toBe('spring');
  expect(openProjectOf(store, bikes, [tea, bikes])).toBeUndefined();
  expect(openProjectOf({ ...store, open: '' }, tea, [tea, bikes])).toBeUndefined();
  // Made before there was a brand.
  const early = { open: 'spring', projects: [project({ brand: 'none' })] };
  expect(openProjectOf(early, undefined, [])?.id).toBe('spring');
  expect(openProjectOf(early, tea, [tea, bikes])?.id).toBe('spring');
});

it('makes a folder in the folder of the brand, with copies of files and links to folders', async () => {
  const photos = path.join(root, 'photos');
  const brief = path.join(root, 'brief.md');
  fs.mkdirSync(photos);
  fs.writeFileSync(brief, 'Brief');
  const { dir } = brand();
  const first = await makeProjectFolder(dir, 'Spring: launch', [brief, photos]);
  expect(first).toEqual({ dir: path.join(dir, 'Projects', 'Spring launch'), folders: [photos] });
  expect(fs.readdirSync(first.dir)).toEqual(['brief.md']);
  const second = await makeProjectFolder(dir, 'Spring: launch', []);
  expect(path.basename(second.dir)).toBe('Spring launch 2');
});

it('lists the files of a project under the project and not under its brand', () => {
  fs.mkdirSync(project().dir, { recursive: true });
  fs.writeFileSync(path.join(project().dir, 'post.md'), 'Post');
  fs.writeFileSync(path.join(brand().dir, 'plan.md'), 'Plan');
  const store = { current: 'tea', brands: [brand()] } as BrandStore;
  const roots = brandFolders(store, root, [project()]);
  const { files, folders } = listFiles(roots);
  expect(files.map(({ name, brandId }) => [name, brandId]).sort()).toEqual([
    ['plan.md', 'tea'],
    ['post.md', 'spring'],
  ]);
  expect(folders).toEqual([]);
  expect(assertInFolders(path.join(project().dir, 'post.md'), roots)).toBeTruthy();
});

it('brings projects to another computer inside the folders of their brands', () => {
  const from = path.join(root, 'from');
  const to = path.join(root, 'to');
  keep(from, [brand({ dir: '/away/tea' })], [project({ dir: '/away/tea/Projects/Spring launch' })]);
  restoreBackup(to, makeBackup(from), path.join(root, 'home'));
  const { projects } = readStore(to, 'projects') as ProjectStore;
  expect(projects[0].dir).toBe(path.join(root, 'home', 'Projects', 'Spring launch'));
  expect(fs.existsSync(projects[0].dir)).toBe(true);
});

it('tells agents how the brand looks, also after the look changes', async () => {
  const config = path.join(root, 'config');
  const read = (dir: string) => fs.readFileSync(path.join(dir, '.goosehints'), 'utf8');
  keep(config, [brand()], [project()]);
  writeStore(config, 'looks', { tea: { color: '#123456', headline: 'serif' } });
  applyRules(config);
  for (const dir of [brand().dir, project().dir]) {
    expect(read(dir)).toContain('## How it looks\n\nMain color #123456.');
    expect(read(dir)).toContain('There is no logo');
  }

  const stop = followLooks(config, () => undefined);
  writeStore(config, 'looks', { tea: { color: '#654321', headline: 'sans' } });
  await vi.waitFor(() => expect(read(brand().dir)).toContain('#654321'), 3000);
  stop();
});

it('follows the looks on a new computer, before there is a settings folder', () => {
  followLooks(path.join(root, 'new'), () => undefined)();
});
