import { app } from 'electron';
import path from 'node:path';

const folder = () => (app.isPackaged ? path.dirname(app.getPath('exe')) : null);

/** An update replaces the folder of the app and everything in it, so the user's files stay out of it. */
export function isInApp(dir: string): boolean {
  const own = folder();
  if (!own) return false;
  const inside = path.relative(own, dir);
  return !inside.startsWith('..') && !path.isAbsolute(inside);
}
