import { live } from './live';

const you = live('', (set) => {
  void Promise.all([
    window.electron.getSetting('yourName'),
    window.electron.brandy.firstName(),
  ]).then(([chosen, account]) => set(chosen ?? account));
  return () => {};
});

export const useYourName = you.useValue;

export async function saveYourName(name: string): Promise<void> {
  you.set(name);
  await window.electron.setSetting('yourName', name);
}
