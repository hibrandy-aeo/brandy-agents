import type { CloudModel, CloudPlan, CloudProblem, CloudState } from '../../../brandy/api';
import type { ProviderDetails } from '../../../types/providers';
import { live } from '../live';

export const CLOUD = 'brandy_cloud';
/** Until people can buy a plan there, only those who are connected already see it. */
export const CLOUD_IS_OPEN = false;
const NEARLY = 80;

const state = live<CloudState | null>(null, (set) => {
  const { cloud } = window.electron.brandy;
  void cloud.state().then(set);
  void cloud.refresh();
  return cloud.onChange(set);
});

export const useCloud = state.useValue;

/** The service lists the model for everyday jobs first, which makes a good start. */
export const asCloudPick = (model: CloudModel, models: CloudModel[]) => ({
  provider: CLOUD,
  model: model.id,
  label: model.name,
  about: model.about,
  reasoning: false,
  recommended: model === models[0],
});

/** The engine always has this service, so whether it is connected comes from the sign-in. */
export const asCloud = (service: ProviderDetails, now: CloudState): ProviderDetails => ({
  ...service,
  provider_type: 'Builtin',
  is_configured: now.step === 'in',
  metadata: {
    ...service.metadata,
    config_keys: [],
    default_model: now.plan ? (now.models[0]?.id ?? '') : '',
    known_models: now.models.map(({ id, room }) => ({
      name: id,
      context_limit: room,
      reasoning: false,
    })),
  },
});

export const CLOUD_PROBLEMS: Record<CloudProblem, string> = {
  declined: 'The connection was turned down in the browser. Try again when you’re ready.',
  'too-late': 'The code is no longer valid. Try again to get a new one.',
  ended: 'This computer is no longer connected to Brandy Cloud. Connect it again.',
  unreachable: 'Brandy Cloud could not be reached. Check the internet connection and try again.',
};

export const CLOUD_NOT_TOLD =
  'Brandy Cloud itself could not be told. You can also remove this computer there, in your account.';

const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

/** "It starts again on 4 January", or when it ends for a plan that was cancelled. */
export const nextDate = ({ startsAgain, ending }: CloudPlan) =>
  ending ? `The plan ends on ${dateOf(startsAgain)}` : `It starts again on ${dateOf(startsAgain)}`;

export const usedLine = ({ name, used }: CloudPlan) => `${Math.round(used)}% of ${name} used`;
export const isNearlyUsed = ({ used }: CloudPlan) => used >= NEARLY;

export const openPage = (address: string) => void window.electron.openExternal(address);
