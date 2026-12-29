import { acpReadDefaults } from '../../../acp/providers';
import { runningDownload } from './downloads';
import { percentOf } from './progress';

/** Says in plain words why a job cannot start yet, before the engine fails on it. */
export async function ensureModel(): Promise<void> {
  const { modelId } = await acpReadDefaults();
  if (modelId) return;
  const coming = runningDownload();
  throw new Error(
    coming
      ? `${coming.name} is still coming, ${percentOf(coming)}% is here. Start the job when it is done.`
      : 'Choose an AI model in Settings first.'
  );
}
