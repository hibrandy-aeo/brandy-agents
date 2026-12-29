import type { Terminal } from '../../../brandy/api';
import { live } from '../live';
import { setPanel, showTab } from '../space/panel';

const api = window.electron.brandy.terminals;

const known = live<Terminal[]>([], (set) => {
  void api.list().then(set);
  return api.onChange(set);
});

/** The open terminals of one brand or project. */
export const useTerminals = (placeId: string) =>
  known.useValue().filter((terminal) => terminal.placeId === placeId);

export async function openTerminal(placeId: string): Promise<Terminal> {
  const terminal = await api.open(placeId);
  showTab(`term:${terminal.id}`);
  return terminal;
}

/** The one that is in use, or a new one. */
export async function toTerminal(placeId: string): Promise<Terminal> {
  const [last] = (await api.list())
    .filter((one) => one.placeId === placeId && !one.ended)
    .slice(-1);
  if (!last) return openTerminal(placeId);
  showTab(`term:${last.id}`);
  return last;
}

export function closeTerminal(id: string): void {
  setPanel({ tab: 'threads' });
  void api.close(id);
}

/** Types a command into the terminal and leaves the Enter key to the user. */
export async function typeCommand(placeId: string, command: string): Promise<void> {
  const { id } = await toTerminal(placeId);
  await api.write(id, command);
}
