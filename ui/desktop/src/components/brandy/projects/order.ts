import type { Project } from '../../../brandy/api';

export type Order = 'opened' | 'name';

/** Pinned ones first, and then by the order the user picked. */
export const inOrder = (projects: Project[], order: Order): Project[] =>
  [...projects].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (order === 'name'
        ? a.name.localeCompare(b.name, undefined, { numeric: true })
        : b.openedAt.localeCompare(a.openedAt))
  );
