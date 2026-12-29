import { restQuiet } from '../../acp/rest';
import { isShown, isWorking } from './threads/status';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const LOOK_EVERY = 15 * SECOND;

/** How long a chat may do nothing before it gives back the memory of its helper programs. */
const PATIENCE = {
  roomy: { shown: 10 * MINUTE, hidden: 2 * MINUTE },
  tight: { shown: MINUTE, hidden: 15 * SECOND },
};

async function restOften(): Promise<void> {
  const { shown, hidden } =
    PATIENCE[(await window.electron.brandy.ram.isTight()) ? 'tight' : 'roomy'];
  await restQuiet((id) => {
    if (isWorking(id)) return Infinity;
    return isShown(id) ? shown : hidden;
  });
}

export function keepMemoryFree(): () => void {
  const timer = setInterval(() => void restOften().catch(() => {}), LOOK_EVERY);
  const stop = window.electron.brandy.ram.onMakeRoom(() => void closeQuiet().catch(() => {}));
  return () => {
    clearInterval(timer);
    stop();
  };
}

const closeQuiet = () => restQuiet((id) => (isWorking(id) ? Infinity : 0));

/** Closes everything that is not at work right now. */
export async function freeMemory(): Promise<void> {
  await closeQuiet();
  await window.electron.brandy.ram.restModel();
}
