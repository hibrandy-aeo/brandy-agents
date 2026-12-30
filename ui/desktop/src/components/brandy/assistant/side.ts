import { live } from '../live';

/** In a narrow window, the list beside the chat with Buddy takes turns with it. */
const side = live(false, () => () => {});

export const useSide = side.useValue;
export const toggleSide = () => side.set(!side.get());
export const closeSide = () => side.set(false);
