import fs from 'node:fs';
import path from 'node:path';
import type { ClaudeGauge } from './api';

const read = (configDir: string, name: string) => {
  try {
    const file = path.join(configDir, 'brandy', 'claude-gauge', path.basename(`${name}.json`));
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** Such as { opus: "Opus 5.6" }. Empty until Claude Code has answered once. */
export const readClaudeNames = (configDir: string): Record<string, string> =>
  read(configDir, 'models') ?? {};

/** What our part around Claude Code wrote down, see brandy/claude-agent/src/gauge.js. */
export function readClaudeGauge(configDir: string, chat: string): ClaudeGauge {
  const limits: ClaudeGauge['limits'] = read(configDir, 'plan')?.limits ?? [];
  return {
    room: read(configDir, `chat-${chat}`),
    limits: limits.filter(({ resetsAt }) => !resetsAt || Date.parse(resetsAt) > Date.now()),
  };
}
