import { useEffect, useState } from 'react';
import { acpListProviderModels } from '../../../acp/providers';
import type { ProviderDetails } from '../../../types/providers';
import { errorMessage } from '../../../utils/conversionUtils';
import { LOCAL_PROVIDER, modelName } from '../modelNames';
import { useLocalModels } from './downloads';
import { asPick, CHATGPT } from './chatgpt';
import { asClaudePicks, CLAUDE_CODE, CLAUDE_START } from './claude';
import { asCloudPick, CLOUD } from './cloud';
import { rememberLabels } from './labelStore';
import { serviceName, useServices } from './services';

export interface Pick {
  provider: string;
  model: string;
  label: string;
  /** What it is good for, in place of its bare id. */
  about?: string;
  reasoning: boolean;
  recommended: boolean;
}

export const onThisComputer = (id: string): Pick => ({
  provider: LOCAL_PROVIDER,
  model: id,
  label: modelName(id),
  reasoning: false,
  recommended: false,
});

export interface ModelGroup {
  id: string;
  name: string;
  models: Pick[];
  error?: string;
  loading?: boolean;
  /** Connected, but its models only answer someone who has a plan there. */
  needsPlan?: boolean;
}

const knownModels = (service: ProviderDetails): Pick[] =>
  service.metadata.known_models.map((model) => ({
    provider: service.name,
    model: model.name,
    label: model.name,
    reasoning: !!model.reasoning,
    recommended: model.name === service.metadata.default_model,
  }));

async function modelsOf(service: ProviderDetails): Promise<ModelGroup> {
  const group = { id: service.name, name: serviceName(service) };
  if (service.name === CHATGPT) {
    const { models } = await window.electron.brandy.chatgpt.state();
    return { ...group, models: first(models.map((model) => asPick(model, models))) };
  }
  if (service.name === CLOUD) {
    const { models, plan } = await window.electron.brandy.cloud.state();
    if (!plan) return { ...group, models: [], needsPlan: true };
    return { ...group, models: models.map((model) => asCloudPick(model, models)) };
  }
  const known = knownModels(service);
  try {
    const models = await acpListProviderModels(service.name);
    const picks = models.map((model) => ({
      provider: service.name,
      model: model.id,
      label: model.name || model.id,
      reasoning: !!model.reasoning,
      recommended: !!model.recommended || model.id === service.metadata.default_model,
    }));
    if (service.name === CLAUDE_CODE) {
      const names = await window.electron.brandy.claude.names();
      return { ...group, models: first(asClaudePicks(picks, names)) };
    }
    return { ...group, models: first(picks.length > 0 ? picks : known) };
  } catch (error) {
    return { ...group, models: first(known), error: known.length ? '' : errorMessage(error) };
  }
}

const first = (picks: Pick[]): Pick[] => [
  ...picks.filter((pick) => pick.recommended),
  ...picks.filter((pick) => !pick.recommended),
];

/** What a service that was just connected starts with. */
export async function bestPick(service: ProviderDetails): Promise<Pick | undefined> {
  if (service.name === CLAUDE_CODE) return CLAUDE_START;
  // A program such as Claude Code takes a while to list its models, and picks a good one itself.
  const models = service.uses_acp ? knownModels(service) : (await modelsOf(service)).models;
  rememberLabels(models);
  const { default_model: model } = service.metadata;
  const own = { provider: service.name, model, label: model, reasoning: false, recommended: true };
  return models.find((one) => one.model === model) ?? (model ? own : undefined);
}

/** What the services said last, so that a list that opens again is there at once. */
let known: ModelGroup[] = [];

/** Every model that is ready to use, by where it runs. */
export function useModelGroups(): ModelGroup[] {
  const services = useServices();
  const local = useLocalModels();
  const [online, setOnline] = useState(known);

  useEffect(() => {
    if (!services) return;
    let stale = false;
    const connected = services.filter((service) => service.is_configured);
    setOnline((before) =>
      connected.map(
        (service) =>
          [...before, ...known].find((group) => group.id === service.name) ?? {
            id: service.name,
            name: serviceName(service),
            models: [],
            loading: true,
          }
      )
    );
    connected.forEach(async (service) => {
      const group = await modelsOf(service);
      known = [...known.filter(({ id }) => id !== group.id), group];
      rememberLabels(group.models);
      if (!stale) {
        setOnline((before) => before.map((other) => (other.id === group.id ? group : other)));
      }
    });
    return () => {
      stale = true;
    };
  }, [services]);

  if (!local?.length) return online;
  return [
    {
      id: LOCAL_PROVIDER,
      name: 'On this computer',
      models: local.map(({ id }) => onThisComputer(id)),
    },
    ...online,
  ];
}
