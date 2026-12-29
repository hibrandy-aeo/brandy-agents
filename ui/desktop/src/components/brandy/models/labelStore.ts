const KEY = 'brandy-model-labels';

const read = (): Record<string, string> => JSON.parse(localStorage.getItem(KEY) ?? '{}');

/** Keeps how a service calls its models, because a chat only knows the bare id of its own. */
export function rememberLabels(picks: { provider: string; model: string; label: string }[]): void {
  const named = picks.filter(({ model, label }) => label !== model);
  if (named.length === 0) return;
  const labels = read();
  named.forEach(({ provider, model, label }) => (labels[`${provider}/${model}`] = label));
  localStorage.setItem(KEY, JSON.stringify(labels));
}

export const rememberedLabel = (provider: string, model: string): string | undefined =>
  read()[`${provider}/${model}`];
