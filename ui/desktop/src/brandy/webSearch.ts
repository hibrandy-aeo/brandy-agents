import fs from 'node:fs';
import path from 'node:path';

/** The switch of the user under Tools. Read each time, because the engine writes this file. */
export function isSearchOff(configDir: string): boolean {
  try {
    const config = fs.readFileSync(path.join(configDir, 'config.yaml'), 'utf8').replace(/\r/g, '');
    return /^ {2}search:\n(?: {4,}.*\n)*? {4}enabled: false$/m.test(config);
  } catch {
    return false;
  }
}
