import type { MenuItem } from '../menu';
import { choicesFrom } from './when';
import { momentOf } from './words';

/** The times to choose from in a menu, with one for any other time. */
export const laterItems = (choose: (at: number) => void, other: () => void): MenuItem[] => [
  ...choicesFrom(new Date()).map(({ label, at }): MenuItem => ({
    icon: 'bell',
    label,
    hint: momentOf(at).replace(/^.* at /, label === 'Next Monday' ? 'Mon ' : ''),
    onSelect: () => choose(at),
  })),
  { icon: 'calendar', label: 'Pick a time', apart: true, onSelect: other },
];
