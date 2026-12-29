import { useEffect } from 'react';
import type {
  ChatGptModel,
  ChatGptProblem,
  ChatGptState,
  ChatGptUseState,
} from '../../../brandy/api';
import type { ProviderDetails } from '../../../types/providers';
import { live } from '../live';
import { useKept } from '../kept';

export const CHATGPT = 'chatgpt_plan';
/** How 0.4 used the plan. It keeps working until the user connects the plan the new way. */
export const OLD_CHATGPT = 'chatgpt_codex';

const state = live<ChatGptState | null>(null, (set) => {
  void window.electron.brandy.chatgpt.state().then(set);
  return window.electron.brandy.chatgpt.onChange(set);
});

export const useChatGpt = state.useValue;

/** OpenAI calls its all-round models "sol", and lists the newest first. */
export const bestOf = (models: ChatGptModel[]): ChatGptModel | undefined =>
  models.find(({ id }) => id.endsWith('-sol')) ?? models[0];

/** From OpenAI's rates for plans, checked on 29 Dec 2026: astra takes 4 times as much as sol. */
const KINDS: Record<string, string> = {
  astra: 'The strongest, and the hardest on your limit',
  sol: 'Strong at everything, and easier on your limit',
  terra: 'Lighter, so your limit lasts longer',
  luna: 'The lightest, for small tasks',
};
const kindOf = (id: string) => id.split('-').at(-1)!;
export const isHungry = (id: string) => kindOf(id) === 'astra';

export const asPick = (model: ChatGptModel, models: ChatGptModel[]) => ({
  provider: CHATGPT,
  model: model.id,
  label: model.name,
  about: KINDS[kindOf(model.id)],
  reasoning: true,
  recommended: model === bestOf(models),
});

/** What the agents took of the plan. Reads again whenever `now` changes. */
export function useChatGptUse(sessionId: string, on = true, now?: unknown) {
  const [use, setUse] = useKept<ChatGptUseState | null>(`plan use ${sessionId}`, null);
  useEffect(() => {
    if (!on) return;
    let stale = false;
    void window.electron.brandy.chatgpt.use(sessionId).then((next) => !stale && setUse(next));
    return () => {
      stale = true;
    };
  }, [sessionId, on, now, setUse]);
  return on ? use : null;
}

/** The engine always has this service, so whether it is connected comes from the sign-in. */
export const asService = (service: ProviderDetails, now: ChatGptState): ProviderDetails => ({
  ...service,
  provider_type: 'Builtin',
  is_configured: now.step === 'in',
  metadata: {
    ...service.metadata,
    config_keys: [],
    default_model: bestOf(now.models)?.id ?? '',
    known_models: now.models.map(({ id, room }) => ({
      name: id,
      context_limit: room,
      reasoning: true,
    })),
  },
});

export const PROBLEMS: Record<ChatGptProblem, string> = {
  declined: 'The sign-in was stopped. Try again when you’re ready.',
  'not-in-plan':
    'This account can’t use its plan in other apps. Try another ChatGPT account, or connect another service.',
  refused: 'ChatGPT’s answer didn’t match this sign-in, so nothing was connected. Try again.',
  'too-late': 'The sign-in page was open for too long. Try again.',
  ended: 'ChatGPT ended this sign-in. Connect it again.',
  unreachable: 'ChatGPT could not be reached. Check the internet connection and try again.',
};

export const NOT_TOLD =
  'ChatGPT itself could not be told. You can also remove Brandy Agents there, under Settings.';

export const manageUsage = () =>
  void window.electron.openExternal('https://chatgpt.com/settings/usage');

const WELCOMED = 'brandy-chatgpt-welcomed';
export const wasWelcomed = () => localStorage.getItem(WELCOMED) === 'yes';
export const rememberWelcome = () => localStorage.setItem(WELCOMED, 'yes');
