import type { Computer, LocalLive } from '../../../brandy/api';
import { toastSuccess } from '../../../toasts';
import { live } from '../live';

const computer = live<Computer | null>(null, (set) => {
  void window.electron.brandy.models.computer().then(set, (error) => {
    console.error('[Brandy] Could not look at the parts of this computer:', error);
  });
  return () => {};
});

/** The parts of this computer that matter for a model. Null until they are known. */
export const useComputer = computer.useValue;

const now = live<LocalLive | null>(null, (set) => window.electron.brandy.models.onLive(set));

/** What the model on this computer does before its first word. */
export const useLocalLive = now.useValue;

export async function tryCard(model: string): Promise<void> {
  toastSuccess({
    title: 'The next answer uses the graphics card',
    msg: 'If it fails there again, the app goes back to the processor.',
  });
  await window.electron.brandy.models.tryCard(model);
}

const size = (bytes: number) => `${Math.round(bytes / 2 ** 30)} GB`;

export function partsLine({ memory, processor, card }: Computer): string {
  const graphics = card && !card.shared && !card.name.startsWith('Apple');
  return [
    `${size(memory)} of memory`,
    ...(graphics ? [`${card.name} with ${size(card.memory)}`] : []),
    processor.replace(/ (\d+-Core )?Processor$|( CPU)? @ .*$/, ''),
  ].join(', ');
}
