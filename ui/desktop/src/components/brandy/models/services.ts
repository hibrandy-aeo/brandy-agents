import {
  acpDeleteCustomProvider,
  acpDeleteProviderConfig,
  acpListCatalogProviderDetails,
  acpListSettingsProviderDetails,
  acpFetchSupportedModels,
  acpGetProviderDetails,
  acpRefreshProviderDetails,
} from '../../../acp/providers';
import type { ConfigKey, ProviderDetails } from '../../../types/providers';
import { LOCAL_PROVIDER } from '../modelNames';
import { live } from '../live';
import { asService, CHATGPT, OLD_CHATGPT } from './chatgpt';
import { asClaude } from './claude';
import { CLAUDE_CODE } from './claudeCode';
import { asCloud, CLOUD, CLOUD_IS_OPEN } from './cloud';
import { asPlan, GEMINI_PLAN, GROK_PLAN, PLAN_PROGRAMS } from './plans';

interface Words {
  name?: string;
  about: string;
  /** Where the user makes a key. */
  keys?: string;
  /** What to say about the bill, when it is not the usual one. */
  bill?: string;
}

/** The services most people have, in the order they see them. */
const KNOWN: Record<string, Words> = {
  [CLOUD]: {
    about: 'Strong models from the makers of this app, with a plan',
    bill: 'Uses what is in your Brandy Cloud plan.',
  },
  [CHATGPT]: {
    name: 'ChatGPT plan',
    about: 'Use the ChatGPT plan you have, with its own web search',
    bill: 'Uses the limits of your ChatGPT plan.',
  },
  [CLAUDE_CODE]: {
    name: 'Claude plan',
    about: 'Use the Claude plan you have, through Claude Code',
    bill: 'Uses the limits of your Claude plan.',
  },
  [GEMINI_PLAN]: {
    name: 'Gemini plan',
    about: 'New. Use the Gemini plan you have, through Google’s Antigravity',
    bill: 'Uses the limits of your Gemini plan.',
  },
  [GROK_PLAN]: {
    name: 'Grok plan',
    about: 'New. Use the Grok plan you have, through xAI’s Grok Build',
    bill: 'Uses the limits of your Grok plan.',
  },
  anthropic: { about: 'Claude models', keys: 'https://platform.claude.com/settings/keys' },
  openai: { about: 'GPT models', keys: 'https://platform.openai.com/api-keys' },
  google: {
    name: 'Google Gemini',
    about: 'Gemini models',
    keys: 'https://aistudio.google.com/apikey',
  },
  openrouter: {
    about: 'One key for the models of every large lab',
    keys: 'https://openrouter.ai/settings/keys',
  },
  github_copilot: {
    about: 'Sign in with your GitHub account',
    bill: 'Uses the limits of your Copilot plan.',
  },
  xai: { name: 'xAI', about: 'Grok models', keys: 'https://console.x.ai' },
  deepseek: { about: 'DeepSeek models', keys: 'https://platform.deepseek.com/api_keys' },
  custom_deepseek: { about: 'DeepSeek models', keys: 'https://platform.deepseek.com/api_keys' },
  mistral: {
    name: 'Mistral',
    about: 'Mistral models',
    keys: 'https://console.mistral.ai/api-keys',
  },
  groq: { about: 'Open models that answer fast', keys: 'https://console.groq.com/keys' },
  ollama: { about: 'Models you already have in Ollama', bill: 'Runs on your own computer.' },
  lmstudio: { about: 'Models you already have in LM Studio', bill: 'Runs on your own computer.' },
  xai_oauth: {
    name: 'SuperGrok plan',
    about: 'Sign in with the Grok plan you pay for',
    bill: 'Uses the limits of your SuperGrok plan.',
  },
  gemini_oauth: { name: 'Gemini with a Google account', about: 'Sign in with Google' },
  [OLD_CHATGPT]: {
    name: 'ChatGPT, the old way',
    about: 'Still works. Connect “ChatGPT plan” to get its web search',
    bill: 'Uses the limits of your ChatGPT plan.',
  },
};
const FIRST = Object.keys(KNOWN).slice(0, 17);
/**
 * Agents of others with tools of their own. Their steps never pass our guardrails, so nobody
 * would be asked. For Claude Code and the programs of other plans we have a part that asks.
 */
const isUnguarded = (service: ProviderDetails) =>
  service.name === 'cursor-agent' ||
  (service.uses_acp && service.name !== CLAUDE_CODE && !PLAN_PROGRAMS[service.name]);

/** The engine's own ways to these plans, which the makers offer only to their own programs. */
const OTHER_WAYS = new Set(['gemini_oauth', 'xai_oauth']);

/** Work on these counts towards a plan that the user has anyway. */
const PLANS: Record<string, string> = {
  [CHATGPT]: 'ChatGPT',
  [OLD_CHATGPT]: 'ChatGPT',
  [CLAUDE_CODE]: 'Claude',
  [GEMINI_PLAN]: 'Gemini',
  [GROK_PLAN]: 'Grok',
  [CLOUD]: 'Brandy Cloud',
  github_copilot: 'Copilot',
  xai_oauth: 'SuperGrok',
};
export const planOf = (provider: string | null | undefined): string | null =>
  (provider && PLANS[provider]) || null;

export const serviceName = (service: ProviderDetails): string =>
  KNOWN[service.name]?.name ??
  (service.name === LOCAL_PROVIDER ? 'This computer' : service.metadata.display_name);

export const serviceAbout = (service: ProviderDetails): string =>
  KNOWN[service.name]?.about ?? service.metadata.description;

export const keyPage = (service: ProviderDetails): string | null =>
  KNOWN[service.name]?.keys ??
  service.metadata.setup_steps?.join(' ').match(/https:\/\/[^\s`')]+/)?.[0] ??
  (service.metadata.model_doc_link || null);

export const billLine = (service: ProviderDetails): string =>
  KNOWN[service.name]?.bill ?? `${serviceName(service)} bills you for what you use.`;

export type Way = 'key' | 'account' | 'app';

/** How a service is connected: with a key, by signing in, or through an app on this computer. */
export function wayOf(service: ProviderDetails): Way {
  if (service.uses_acp) return 'app';
  return service.metadata.config_keys.some((key) => key.oauth_flow) ? 'account' : 'key';
}

const rank = (service: ProviderDetails): number => {
  const place = FIRST.indexOf(service.name);
  return place === -1 ? FIRST.length : place;
};

export const byRank = (a: ProviderDetails, b: ProviderDetails): number =>
  rank(a) - rank(b) || serviceName(a).localeCompare(serviceName(b));

export const isFirst = (service: ProviderDetails): boolean => FIRST.includes(service.name);

const services = live<ProviderDetails[] | null>(null, () => {
  void refreshServices();
  const again = () => void refreshServices();
  const stop = [
    window.electron.brandy.chatgpt.onChange(again),
    window.electron.brandy.cloud.onChange(again),
    window.electron.brandy.claude.onChange(({ doing }) => !doing && again()),
    window.electron.brandy.plans.onChange((all) =>
      Object.values(all).every(({ doing }) => !doing) ? again() : undefined
    ),
  ];
  return () => stop.forEach((one) => one());
});

/** Every service that can be set up, without this computer's own models. Null until it is known. */
export const useServices = services.useValue;

export async function refreshServices(): Promise<ProviderDetails[]> {
  const [all, facts, chatgpt, claude, plans, cloud] = await Promise.all([
    acpListSettingsProviderDetails(),
    window.electron.brandy.serviceFacts(),
    window.electron.brandy.chatgpt.state(),
    window.electron.brandy.claude.state(),
    window.electron.brandy.plans.states(),
    window.electron.brandy.cloud.state(),
  ]);
  const list = all
    .filter((service) => service.name !== LOCAL_PROVIDER && !service.deprecated)
    .map((service) => {
      if (service.name === CHATGPT) return asService(service, chatgpt);
      if (service.name === CLAUDE_CODE) return asClaude(service, claude);
      if (PLAN_PROGRAMS[service.name]) return asPlan(service, plans);
      if (service.name === CLOUD) return asCloud(service, cloud);
      const fact = facts[service.name];
      return fact
        ? { ...service, is_configured: service.is_configured && fact.connected }
        : service;
    })
    .filter((service) => !isUnguarded(service))
    // There is a better way to use the same plan now.
    .filter((service) => service.is_configured || service.name !== OLD_CHATGPT)
    .filter((service) => service.is_configured || !OTHER_WAYS.has(service.name))
    .filter((service) => service.is_configured || service.name !== CLOUD || CLOUD_IS_OPEN)
    .sort(byRank);
  services.set(list);
  return list;
}

let more: Promise<ProviderDetails[]> | null = null;

/** Services from the public model catalogue that the engine can also reach. */
export function moreServices(): Promise<ProviderDetails[]> {
  more ??= acpListCatalogProviderDetails().catch((error) => {
    more = null;
    throw error;
  });
  return more;
}

/** False when the service itself could not be told, so that it still counts there. */
export async function disconnect(service: ProviderDetails): Promise<boolean> {
  let told = true;
  if (service.name === CHATGPT) told = await window.electron.brandy.chatgpt.signOut();
  else if (service.name === CLOUD) told = await window.electron.brandy.cloud.signOut();
  else if (PLAN_PROGRAMS[service.name]) {
    await window.electron.brandy.plans.signOut(PLAN_PROGRAMS[service.name].kind);
    await acpDeleteProviderConfig(service.name);
  } else if (service.provider_type === 'Custom') await acpDeleteCustomProvider(service.name);
  else await acpDeleteProviderConfig(service.name);
  await refreshServices();
  return told;
}

/** Fails with what the service said when it does not answer or does not take the key. */
export async function tryService(
  service: ProviderDetails,
  newKey?: string
): Promise<ProviderDetails> {
  if (wayOf(service) === 'app') {
    const { provider, readinessError } = await acpRefreshProviderDetails(service.name);
    const problem = readinessError ?? provider.last_refresh_error;
    if (problem) throw new Error(problem);
    return provider;
  }
  const refusal = newKey && (await window.electron.brandy.keyRefusal(service.name, newKey));
  if (refusal) throw new Error(refusal);
  await acpFetchSupportedModels(service.name);
  return acpGetProviderDetails(service.name);
}

const WAKE: Record<string, string> = {
  ollama: 'Open it on this computer',
  lmstudio: 'Open it on this computer, start its server',
};

/** The first line says what to do. The service's own words follow for whoever needs them. */
export function whyRefused(service: ProviderDetails, error: string): string {
  const name = serviceName(service);
  if (/\b40[13]\b|unauthori|authenticat|invalid.{0,12}key|permission|forbidden/i.test(error)) {
    return `${name} did not accept this. Check that you copied the whole key.`;
  }
  if (/\b429\b|quota|credit|billing|insufficient/i.test(error)) {
    return `${name} says the account has no credit left. Add some there and try again.`;
  }
  if (/dns|connect|network|timed? ?out|unreachable|sending request/i.test(error)) {
    return `${name} did not answer. ${WAKE[service.name] ?? 'Check the internet connection'} and try again.`;
  }
  return `${name} sent an error. Try again in a minute.`;
}

export const mainKeys = (service: ProviderDetails): ConfigKey[] => {
  const main = service.metadata.config_keys.filter(
    (key) => !key.oauth_flow && (key.primary || (key.required && !key.default))
  );
  // A server on your own computer only needs its address.
  const hasAddress = main.some((key) => !key.secret && key.default);
  return main.filter((key) => key.required || !key.secret || !hasAddress);
};

export const otherKeys = (service: ProviderDetails): ConfigKey[] => {
  const main = mainKeys(service);
  return service.metadata.config_keys.filter((key) => !key.oauth_flow && !main.includes(key));
};

const UPPER = ['API', 'AWS', 'GCP', 'ID', 'MS', 'TTL', 'URL'];

/** "AZURE_OPENAI_DEPLOYMENT_NAME" of Azure OpenAI is "Deployment name" to the user. */
export function keyLabel(key: ConfigKey, service: ProviderDetails): string {
  if (/(API_KEY|_KEY|PASSWORD)$/.test(key.name)) return 'Key';
  if (/(HOST|BASE_URL|ENDPOINT)$/.test(key.name)) return 'Address';
  const own = `${service.name} ${service.metadata.display_name} aws gcp`.toUpperCase();
  const words = key.name.split('_');
  while (words.length > 1 && own.includes(words[0])) words.shift();
  const text = words.map((word) => (UPPER.includes(word) ? word : word.toLowerCase())).join(' ');
  return text[0].toUpperCase() + text.slice(1);
}
