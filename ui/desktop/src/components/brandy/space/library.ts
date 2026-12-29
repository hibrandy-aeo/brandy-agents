import type { Artifact, Brand, Library } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { live } from '../live';
import { onThreadFinished } from '../threads/status';

const artifacts = live<Artifact[]>([], (set) => {
  void window.electron.brandy.artifacts.list().then(set);
  return window.electron.brandy.artifacts.onChange(set);
});

/** What agents made with the app's own tools, newest first. */
export const useArtifacts = artifacts.useValue;

interface Shelf {
  library: Library | null;
  error: string;
}

let read = () => {};

const shelf = live<Shelf>({ library: null, error: '' }, (set) => {
  read = () =>
    void window.electron.brandy.files.list().then(
      (library) => set({ library, error: '' }),
      (e) => set({ ...shelf.get(), error: errorMessage(e, 'Could not read your folder.') })
    );
  read();
  window.addEventListener('focus', read);
  const stops = [onThreadFinished(read), window.electron.brandy.artifacts.onChange(read)];
  return () => {
    window.removeEventListener('focus', read);
    stops.forEach((stop) => stop());
  };
});

/** Every file in the folders of the brands. */
export const useLibrary = shelf.useValue;
export const reloadLibrary = () => read();

const samePlace = (path: string) => path.replace(/[\\/]+/g, '/').toLowerCase();

const isInside = (path: string, dir: string) =>
  samePlace(path).startsWith(`${samePlace(dir).replace(/\/$/, '')}/`);

type Place = Pick<Brand, 'id' | 'dir'>;

/** Whose folder a file is in. That of a project is inside that of its brand, so the inner one counts. */
export const ownerOf = (path: string, places: Place[]): string | undefined =>
  places.filter(({ dir }) => isInside(path, dir)).sort((a, b) => b.dir.length - a.dir.length)[0]
    ?.id;
