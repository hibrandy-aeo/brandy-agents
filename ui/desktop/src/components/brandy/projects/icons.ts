import { ICONS, type IconName } from '../marks';

export const PROJECT_ICONS = [
  'projects',
  'rocket',
  'calendar',
  'mail',
  'chart',
  'globe',
  'image',
  'play',
  'cart',
  'heart',
  'book',
  'agents',
] as const satisfies readonly IconName[];

/** The names of icons are kept in a file, which can come from another version. */
export const iconOf = ({ icon }: { icon: string }): IconName =>
  icon in ICONS ? (icon as IconName) : 'projects';
