import type { BrowserWindow, NativeTheme, TitleBarOverlayOptions } from 'electron';
import type { Settings } from '../utils/settings';

const TITLE_BAR_HEIGHT = 40;
const COLOR = /^#[0-9a-f]{6}$/i;

const heightAt = (zoom: number) => Math.round(TITLE_BAR_HEIGHT * zoom);

export const zoomOf = ({ appearance }: Pick<Settings, 'appearance'>) =>
  Math.min(200, Math.max(50, appearance.zoom)) / 100;

/** The colors for the first moment, before the page reports its own. */
export function titleBarOverlay(theme: Pick<NativeTheme, 'shouldUseDarkColors'>, zoom: number) {
  return theme.shouldUseDarkColors
    ? { color: '#191919', symbolColor: '#f3f3f3', height: heightAt(zoom) }
    : { color: '#ffffff', symbolColor: '#161618', height: heightAt(zoom) };
}

const hasOverlay = process.platform !== 'darwin';

export function setTitleBar(
  window: BrowserWindow,
  { color, symbolColor }: { color: string; symbolColor: string }
): void {
  if (!hasOverlay || !COLOR.test(color) || !COLOR.test(symbolColor)) return;
  const overlay: TitleBarOverlayOptions = {
    color,
    symbolColor,
    height: heightAt(window.webContents.getZoomFactor()),
  };
  window.setTitleBarOverlay(overlay);
}

/** Makes everything in a window larger or smaller, with the strip that holds its buttons. */
export function zoomTo(window: BrowserWindow, zoom: number): void {
  if (window.webContents.getZoomFactor() === zoom) return;
  window.webContents.setZoomFactor(zoom);
  if (hasOverlay) window.setTitleBarOverlay({ height: heightAt(zoom) });
}
