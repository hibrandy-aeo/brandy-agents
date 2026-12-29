import { LOCAL_PROVIDER, modelName } from '../modelNames';
import { planOf } from './services';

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

/** Programs such as Claude Code pick the model themselves until somebody else does. */
const THEIR_CHOICE = ['current', 'default'];

export function labelOf(provider: string, model: string): string {
  if (provider === LOCAL_PROVIDER) return modelName(model);
  const plan = planOf(provider);
  if (plan && THEIR_CHOICE.includes(model)) return plan;
  return read()[`${provider}/${model}`] ?? model;
}
