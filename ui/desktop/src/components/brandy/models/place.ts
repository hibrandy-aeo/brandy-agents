import type { Drive, ModelStorage } from '../../../brandy/api';
import { refreshModelStorage } from '../modelStorage';
import { refreshLocalModels, remember, startDownload, type Wanted } from './downloads';

/** A drive that is full to the last byte makes the whole computer stumble. */
const SPARE = 300e6;

/** Room that a new model needs. */
export const roomFor = (size: number): number => size + SPARE;

export const heldBytes = (storage: ModelStorage): number =>
  Math.max(0, storage.used - storage.unfinished);

/** Room that a drive needs before the models can live there. */
export function roomAt(storage: ModelStorage, drive: Drive, size: number): number {
  const coming = size ? roomFor(size) : SPARE;
  return drive.dir === storage.dir ? coming : coming + heldBytes(storage);
}

export const driveLabel = (drive: string): string =>
  drive === 'This computer' ? 'this computer' : drive;

/** The drives to pick from. The one with the models in it keeps their folder. */
export const drivesOf = (storage: ModelStorage): Drive[] =>
  storage.drives.map((drive) =>
    drive.id === storage.drive ? { ...drive, dir: storage.dir } : drive
  );

/** Makes a folder the home of the models. The ones that are here already move along. */
export async function liveAt(dir: string): Promise<{ restart: boolean; leftBehind: string[] }> {
  const storage = await refreshModelStorage();
  if (storage?.dir === dir) return { restart: false, leftBehind: [] };
  const { models } = window.electron.brandy;
  const here = await refreshLocalModels();
  for (const model of here) {
    if (model.awake) await models.sleep(model.id);
  }
  const repos = [...new Set(here.map((model) => model.repo))];
  const result = repos.length
    ? await models.move(dir, repos)
    : { ...(await models.use(dir)), leftBehind: [] };
  await Promise.all([refreshModelStorage(), refreshLocalModels()]);
  return result;
}

/**
 * Saves the models in this folder and fetches one. Says whether the app has to restart
 * first, after which the download starts by itself.
 */
export async function fetchModelTo(
  dir: string,
  wanted: Wanted
): Promise<{ restart: boolean; leftBehind: string[] }> {
  const result = await liveAt(dir);
  if (result.restart) remember(wanted);
  else await startDownload(wanted);
  return result;
}
