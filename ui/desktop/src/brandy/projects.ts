import type { Brand, Look, Project, ProjectStore } from './api';
import { brandText, moreFiles } from './brandText';

/** Work that belongs to no brand has a place as well. */
export const NO_BRAND = 'none';

/** A project from before the first brand moves in with that brand. */
export const brandOfProject = (project: Project, brands: Brand[]): Brand | undefined =>
  brands.find(({ id }) => id === project.brand) ?? brands[0];

/** The project on screen. Another brand on screen means that none is. */
export const openProjectOf = (
  { open, projects }: ProjectStore,
  brand: Brand | undefined,
  brands: Brand[]
): Project | undefined => {
  const project = projects.find(({ id }) => id === open);
  return project && brandOfProject(project, brands)?.id === brand?.id ? project : undefined;
};

/** What agents read in the folder of a project: the brand it is for, and then the project. */
export function projectText(
  project: Project,
  brand?: Brand,
  scope?: string,
  look?: Partial<Look>
): string {
  const about = brand && brandText(brand, 'This project is for this brand.', brand.dir, look);
  const parts: [string, string][] = [
    ['Name', project.name],
    ['What we work on', project.goal],
    ['Instructions for this project', project.instructions],
    ['More of its files', moreFiles(project.folders)],
  ];
  const filled = parts.filter(([, value]) => value.trim());
  const lead =
    scope ??
    'All work in this folder is for this project. Read its files when they help. Do not ask for what is written here.';
  const text = `# The project\n\n${lead}\n\n${filled
    .map(([label, value]) => `## ${label}\n\n${value.trim()}`)
    .join('\n\n')}`;
  return [about, text].filter(Boolean).join('\n\n');
}
