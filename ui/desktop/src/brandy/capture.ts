import { BrowserWindow, desktopCapturer, screen, systemPreferences } from 'electron';
import type { CapturePlace } from './api';

const PREVIEW = { width: 480, height: 300 };
/** Windows fade out, and a picture taken too early still shows them. */
const FADE_MS = 350;

const isScreen = (id: string) => id.startsWith('screen:');
/** The last part of an id says who is asking, not which window it is. */
const sameWindow = (id: string) => id.split(':').slice(0, 2).join(':');

export const mayCapture = (): boolean =>
  process.platform !== 'darwin' || systemPreferences.getMediaAccessStatus('screen') === 'granted';

/** What a picture can be taken of. Null when the Mac does not allow it yet. */
export async function capturePlaces(): Promise<CapturePlace[] | null> {
  const allowed = mayCapture();
  // The first try is what makes a Mac ask, and what puts the app on its list.
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: PREVIEW,
  });
  if (!allowed) return null;
  const own = new Set(
    BrowserWindow.getAllWindows().map((window) => sameWindow(window.getMediaSourceId()))
  );
  return sources
    .filter((source) => !own.has(sameWindow(source.id)) && !source.thumbnail.isEmpty())
    .map((source) => ({
      id: source.id,
      name: source.name,
      screen: isScreen(source.id),
      preview: source.thumbnail.toDataURL(),
    }));
}

/** A picture in full size. For a whole screen, the app steps aside first. */
export async function capture(id: string, window: BrowserWindow | null): Promise<string | null> {
  const sides = screen
    .getAllDisplays()
    .map(({ size, scaleFactor }) => [size.width * scaleFactor, size.height * scaleFactor]);
  const aside = isScreen(id) ? window : null;
  aside?.hide();
  try {
    if (aside) await new Promise((resolve) => setTimeout(resolve, FADE_MS));
    const sources = await desktopCapturer.getSources({
      types: [isScreen(id) ? 'screen' : 'window'],
      thumbnailSize: {
        width: Math.max(...sides.map(([width]) => width)),
        height: Math.max(...sides.map(([, height]) => height)),
      },
    });
    const picture = sources.find((source) => source.id === id)?.thumbnail;
    return picture && !picture.isEmpty() ? picture.toDataURL() : null;
  } finally {
    aside?.show();
  }
}
