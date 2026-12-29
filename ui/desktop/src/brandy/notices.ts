import { app, Notification } from 'electron';

const shown = new Map<string, Notification>();

/** Takes a notification away, also from the list that the system keeps. */
export function withdraw(about: string): void {
  shown.get(about)?.close();
  shown.delete(about);
}

/** Shows one notification for each thing it is about: a newer one takes the place of the old one. */
export function notice(
  about: string,
  { title, body, silent }: { title: string; body: string; silent: boolean },
  onClick: () => void
): void {
  withdraw(about);
  const note = new Notification({
    title: title.slice(0, 200),
    body: body.slice(0, 500),
    silent,
  });
  note.on('click', onClick);
  shown.set(about, note);
  note.show();
}

/** Whoever is back in the app sees there what the notifications were about. */
export function clearNoticesOnReturn(): void {
  app.on('browser-window-focus', () => [...shown.keys()].forEach(withdraw));
}
