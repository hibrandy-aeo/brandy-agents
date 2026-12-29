import type { Brand, Project } from '../../../brandy/api';
import { sameFor } from '../sameFor';
import { NO_BRAND, useBrands, useProjects, useSpace, useStoresReady } from '../workflows/store';

const together = sameFor((brands: Brand[], projects: Project[]): (Brand | Project)[] => [
  ...brands,
  ...projects,
]);

/**
 * What is on screen, a brand or one of its projects, and the chat that leads the work there.
 * Threads, pins and views are kept by the id of that place.
 */
export function useHere() {
  const { current: brand, brands } = useBrands();
  const { open: project, projects } = useProjects();
  const { chats } = useSpace();
  const ready = useStoresReady('brands', 'projects', 'space', 'threads');
  const place: Brand | Project | undefined = project ?? brand;
  const placeId = place?.id ?? NO_BRAND;
  const places = together(brands, projects);
  return {
    brand,
    project,
    place,
    placeId,
    places,
    chats,
    mainId: chats[placeId] as string | undefined,
    ready,
  };
}
