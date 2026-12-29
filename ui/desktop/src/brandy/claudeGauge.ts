import fs from 'node:fs';
import path from 'node:path';
import type { ClaudeGauge } from './api';

/** What our part around Claude Code wrote down, see brandy/claude-agent/src/gauge.js. */
export function readClaudeGauge(configDir: string, chat: string): ClaudeGauge {
  const read = (name: string) => {
    try {
      const file = path.join(configDir, 'brandy', 'claude-gauge', path.basename(`${name}.json`));
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  };
  const limits: ClaudeGauge['limits'] = read('plan')?.limits ?? [];
  return {
    room: read(`chat-${chat}`),
    limits: limits.filter(({ resetsAt }) => !resetsAt || Date.parse(resetsAt) > Date.now()),
  };
}
