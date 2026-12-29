import { LOCAL_PROVIDER, modelName } from '../modelNames';
import { rememberedLabel } from './labelStore';
import { planOf } from './services';

/** Programs such as Claude Code pick the model themselves until somebody else does. */
const THEIR_CHOICE = ['current', 'default'];

export function labelOf(provider: string, model: string): string {
  if (provider === LOCAL_PROVIDER) return modelName(model);
  const plan = planOf(provider);
  if (plan && THEIR_CHOICE.includes(model)) return plan;
  return rememberedLabel(provider, model) ?? model;
}
