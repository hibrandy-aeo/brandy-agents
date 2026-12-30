import type { Brand, Project } from '../../../brandy/api';
import { brandOfProject } from '../../../brandy/projects';

const parts = (folder: string) => folder.split(/[\\/]+/).filter(Boolean);
/** Windows takes capitals and small letters for the same. */
const same = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

const isIn = (folder: string, parent: string) => {
  const [inner, outer] = [parts(folder), parts(parent)];
  return outer.length > 0 && outer.every((part, at) => same(part, inner[at] ?? ''));
};

export interface WorkPlace {
  brand?: Brand;
  project?: Project;
  /** The folder of the brand or project has its facts in a file that agents read by themselves. */
  knowsIt: boolean;
}

/**
 * Which brand or project a folder is for. One that the user names wins, then one that has its
 * folder there, then the brand that is open in the app.
 */
export function placeOf(
  folder: string,
  named: string,
  { brands, projects, current }: { brands: Brand[]; projects: Project[]; current?: Brand }
): WorkPlace {
  const all = [
    ...projects.map((project) => ({
      name: project.name,
      dir: project.dir,
      project,
      brand: brandOfProject(project, brands),
    })),
    ...brands.map((brand) => ({ name: brand.name, dir: brand.dir, brand, project: undefined })),
  ];
  // The innermost folder counts, because projects can lie inside the folder of their brand.
  const there = all
    .filter(({ dir }) => isIn(folder, dir))
    .sort((a, b) => parts(b.dir).length - parts(a.dir).length)[0];
  const wanted = named ? all.findLast(({ name }) => same(name, named)) : undefined;
  if (named && !wanted) {
    const names = brands.map(({ name }) => name).join(', ');
    throw new Error(`There is no brand "${named}".${names && ` You have: ${names}.`}`);
  }
  const { brand, project, dir } = wanted ?? there ?? { brand: current, dir: current?.dir };
  return { brand, project, knowsIt: !!dir && isIn(folder, dir) && isIn(dir, folder) };
}
