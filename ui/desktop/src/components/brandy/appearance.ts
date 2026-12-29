import { defaultAppearance, type Appearance } from '../../utils/settings';
import { live } from './live';

const FACES: Record<Appearance['font'], string> = {
  brandy: "'Figtree Variable', 'Segoe UI', system-ui, sans-serif",
  system: "system-ui, 'Segoe UI', sans-serif",
  clear: "Verdana, 'DejaVu Sans', Geneva, sans-serif",
};
const ANSWER_FACES: Record<Appearance['answerFont'], string> = {
  same: 'var(--font-sans)',
  serif: "Georgia, Cambria, 'Times New Roman', serif",
  clear: FACES.clear,
  mono: 'var(--font-mono)',
};
const CODE_FACE = "'Cascadia Mono', Consolas, ui-monospace, Menlo, monospace";
const WIDTHS: Record<Appearance['width'], string> = {
  narrow: '640px',
  normal: '768px',
  wide: '1040px',
};

export const appearance = live<Appearance>(defaultAppearance, () => () => {});
export const useAppearance = appearance.useValue;

/** The user or the computer asked for less movement. */
export const isCalm = () =>
  appearance.get().motion === 'less' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function applyAppearance(): void {
  const now = appearance.get();
  const { style, dataset } = document.documentElement;
  // A quote would end the name of the font and start something else.
  const codeFont = now.codeFont.replace(/["\\;]/g, '').trim();
  style.setProperty('--font-sans', FACES[now.font]);
  style.setProperty('--font-mono', codeFont ? `"${codeFont}", ${CODE_FACE}` : CODE_FACE);
  style.setProperty('--b-answer', ANSWER_FACES[now.answerFont]);
  style.setProperty('--b-chat', `${now.textSize}px`);
  style.setProperty('--b-code', `${now.codeSize}px`);
  style.setProperty('--b-wide', WIDTHS[now.width]);
  dataset.contrast = now.contrast;
  dataset.motion = now.motion;
  dataset.code = now.codeTheme;
}

function take(next: Appearance): void {
  appearance.set({ ...defaultAppearance, ...next });
  applyAppearance();
}

/** Reads the choices once, and follows what the user changes in another window. */
export function followAppearance(): () => void {
  void window.electron.getSetting('appearance').then(take);
  return window.electron.on('appearance-changed', (_event, next) => take(next as Appearance));
}

export async function changeAppearance(change: Partial<Appearance>): Promise<void> {
  const next = { ...appearance.get(), ...change };
  take(next);
  await window.electron.setSetting('appearance', next);
}
