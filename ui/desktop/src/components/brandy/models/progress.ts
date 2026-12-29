import { gb } from '../ui';
import type { Download } from './downloads';

type Coming = Pick<Download, 'progress' | 'size'>;

export function percentOf({ progress }: Coming): number {
  return progress?.total ? Math.min(100, Math.floor((progress.done / progress.total) * 100)) : 0;
}

function timeLeft(seconds: number): string {
  if (seconds < 90) return 'about a minute left';
  if (seconds < 3600) return `about ${Math.round(seconds / 60)} minutes left`;
  const hours = Math.round(seconds / 3600);
  return hours === 1 ? 'about an hour left' : `about ${hours} hours left`;
}

export function progressLine({ progress, size }: Coming): string {
  if (!progress || progress.step === 'connecting') return 'Starting';
  if (progress.step === 'checking') return 'Checking the part that is already here';
  const line = `${gb(progress.done)} of ${gb(progress.total || size)}`;
  if (progress.step === 'waiting') return `${line}. The connection is gone, trying again`;
  if (!progress.speed) return line;
  return `${line}, ${timeLeft((progress.total - progress.done) / progress.speed)}`;
}

/** Why a download stopped, and what helps. */
export function whyStopped({ error = '' }: Pick<Download, 'error'>): string {
  if (/^40[13]\b/.test(error)) {
    return 'This model is only for people with a Hugging Face account. Pick another one.';
  }
  if (/^404\b|any more$/.test(error)) return 'It is gone from Hugging Face. Pick another model.';
  if (/damaged$/.test(error)) return 'The file arrived damaged. Try again to get a new one.';
  return 'The connection was lost. It goes on from where it was.';
}
