import { readFileSync } from 'node:fs';
import { jobFile } from './here.js';

/** The job a call belongs to. Claude Code doesn't say it, so there our launcher keeps it in a file. */
export function jobOf(meta) {
  const told = meta?.['agent-session-id'];
  const file = jobFile();
  if (told || !file) return told ?? null;
  try {
    return readFileSync(file, 'utf8').trim() || null;
  } catch {
    return null;
  }
}
