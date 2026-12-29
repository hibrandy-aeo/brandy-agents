import { useEffect } from 'react';
import type { ClaudeGauge, ClaudeProblem, ClaudeState } from '../../../brandy/api';
import { worksByItself } from '../../../acp/notes';
import type { ProviderDetails } from '../../../types/providers';
import { live } from '../live';
import { rememberLabels } from './labels';
import type { Pick } from './modelList';
import { useKept } from '../kept';

/** The engine's name for work that goes through the user's own Claude Code. */
export const CLAUDE_CODE = 'claude-acp';

const state = live<ClaudeState | null>(null, (set) => {
  void window.electron.brandy.claude.state().then(set);
  return window.electron.brandy.claude.onChange(set);
});

export const useClaude = state.useValue;

export const asClaude = (service: ProviderDetails, now: ClaudeState): ProviderDetails => ({
  ...service,
  is_configured: service.is_configured && now.step === 'in',
});

/** "max" is "Claude Max" to the user. */
export const claudePlan = ({ plan }: ClaudeState): string =>
  plan ? `Claude ${plan[0].toUpperCase()}${plan.slice(1)}` : 'Claude';

export const manageClaudeUsage = () =>
  void window.electron.openExternal('https://claude.ai/settings/usage');

/** Null for chats that no program of a plan has a part in. Reads again whenever `now` changes. */
export function useClaudeGauge(sessionId: string, provider: string | null, now: unknown) {
  const [gauge, setGauge] = useKept<ClaudeGauge | null>(`gauge ${sessionId}`, null);
  const has = worksByItself(provider);
  useEffect(() => {
    if (!has) return;
    let stale = false;
    void window.electron.brandy.claude.gauge(sessionId).then((next) => !stale && setGauge(next));
    return () => {
      stale = true;
    };
  }, [sessionId, has, now, setGauge]);
  return has ? gauge : null;
}

/** Claude Code's own short names. They always mean the newest model, unlike the full names. */
const NEWEST: Record<string, { label: string; about: string; recommended: boolean }> = {
  opus: { label: 'Claude Opus', about: 'The newest one, for hard work', recommended: true },
  sonnet: { label: 'Claude Sonnet', about: 'The newest one, for everyday work', recommended: true },
  haiku: { label: 'Claude Haiku', about: 'The newest one, fast and light', recommended: false },
  fable: { label: 'Claude Fable', about: 'The newest one', recommended: false },
  default: { label: 'Claude chooses', about: 'What your plan starts with', recommended: false },
};

const withVersion = (names: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(names)
      .filter(([, name]) => /\d/.test(name))
      .map(([id, name]) => [id, `Claude ${name}`])
  );

/** So that a chat says which version answers, also when nobody has opened the list of models. */
export async function rememberClaudeNames(): Promise<void> {
  const names = withVersion(await window.electron.brandy.claude.names());
  rememberLabels(
    Object.entries(names)
      .filter(([id]) => id !== 'default')
      .map(([model, label]) => ({ provider: CLAUDE_CODE, model, label }))
  );
}

/** `names` tells the version behind each short name, such as "Opus 5.6". */
export function asClaudePicks(picks: Pick[], names: Record<string, string> = {}): Pick[] {
  const named = (id: string) => {
    const label = withVersion(names)[id];
    return label ? { label } : {};
  };
  const short = Object.keys(NEWEST).flatMap((id) =>
    picks
      .filter(({ model }) => model === id)
      .map((pick) => ({ ...pick, ...NEWEST[id], ...(id === 'default' ? {} : named(id)) }))
  );
  if (short.length === 0) return picks;
  const full = picks.filter(({ model }) => !NEWEST[model]);
  return [...short, ...full.map((pick) => ({ ...pick, ...named(pick.model), recommended: false }))];
}

/** The best one, because what a plan starts with can be a smaller model. */
export const CLAUDE_START: Pick = {
  provider: CLAUDE_CODE,
  model: 'opus',
  reasoning: true,
  ...NEWEST.opus,
};

export const CLAUDE_PROBLEMS: Record<ClaudeProblem, string> = {
  'not-installed':
    'Claude Code could not be installed. Check the internet connection and the free space on your main drive, then try again.',
  'not-signed-in': 'The sign-in wasn’t finished. Try again when you’re ready.',
  'too-late': 'The sign-in page was open for too long. Try again.',
  'no-part':
    'You’re signed in, but a small part that agents need could not be downloaded. Check the internet connection, then try again.',
};
