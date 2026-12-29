import type { IconName } from '../brandy/marks';

export interface PageLink {
  path: string;
  label: string;
  icon: IconName;
  /** Other pages that light up this one in the sidebar. */
  covers?: string[];
}

export const WORK_PAGES: PageLink[] = [
  { path: '/projects', label: 'Projects', icon: 'projects' },
  { path: '/library', label: 'Library', icon: 'library' },
  { path: '/workflows', label: 'Workflows', icon: 'workflows' },
  { path: '/agents', label: 'Agents', icon: 'agents' },
  { path: '/plugins', label: 'Plugins', icon: 'plug', covers: ['/skills', '/tools'] },
];

export const SETUP_PAGES: PageLink[] = [
  { path: '/brand', label: 'Brand', icon: 'brand' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
];

export const isCurrent = (page: PageLink, pathname: string): boolean =>
  [page.path, ...(page.covers ?? [])].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
