import { getTextAndImageContent, type Message } from '../../../types/message';

/** The engine writes what went wrong into the conversation, as if the agent had said it. */
const ENGINE_SAYS = {
  room: /^Context length exceeded: ([\s\S]*?)\s+The conversation is too long for the model's context window\.$/,
  line: /^Network error: ([\s\S]*?)\s+Please resend your message to try again\.$/,
  refused:
    /^The provider refused this request\.\s+([\s\S]*?)\s+Please start a new session to continue[\s\S]*$/,
  key: /^Ran into this error: Authentication error: ([\s\S]*?)\.\s+Please retry [\s\S]*$/,
  other: /^Ran into this error: ([\s\S]*?)\.\s+Please retry [\s\S]*$/,
};

/** Plans say exactly what is wrong, in a mark that this app adds or in OpenAI's own code. */
const PLAN_SAYS = /\(ChatGPT: (\w+)\)|subscription_sharing_(\w+)/;
const CLOUD_SAYS = /\(Brandy Cloud: (\w+)\)/;
const CLOUD_KINDS: Record<string, TroubleKind> = {
  allowance_used: 'cloudUsedUp',
  no_plan: 'cloudNoPlan',
  not_signed_in: 'cloudOut',
};
const PLAN_KINDS: Record<string, TroubleKind> = {
  usage_limit_exceeded: 'limit',
  ended: 'signedOut',
  invalid_user: 'signedOut',
  user_not_eligible: 'notInPlan',
};
/** With a smaller model that does fit, when there is one. */
const COMPUTER_SAYS = /\(This computer: (\w+)(?:, (\S+))?\)/;
const COMPUTER_KINDS: Record<string, TroubleKind> = { no_room: 'noRoom', ran_low: 'ranLow' };
/** Written by our part between the engine and the program of a plan. */
const PLAN_OUT = 'connect this plan again';
const CLAUDE_SAYS = /claude.{0,40}(not (logged|signed) in|log ?in)|\/login|claude-agent-acp/i;

export type TroubleKind =
  | keyof typeof ENGINE_SAYS
  | 'limit'
  | 'signedOut'
  | 'notInPlan'
  | 'claudeOut'
  | 'noRoom'
  | 'ranLow'
  | 'cloud'
  | 'cloudUsedUp'
  | 'cloudNoPlan'
  | 'cloudOut';

/** What a scheduled run can stop at. One whose model never started has no chat to tell it in. */
export type StopKind = TroubleKind | 'noStart';

/** The first sentence about it, wherever it is told. */
export const WHAT_WENT_WRONG: Record<StopKind, string> = {
  room: 'This chat is more than the model can take in.',
  line: 'The model could not be reached.',
  refused: 'The service refused this request.',
  limit: 'Usage limit reached.',
  signedOut: 'ChatGPT ended the sign-in.',
  notInPlan: 'This ChatGPT account can’t use its plan in other apps.',
  claudeOut: 'Claude Code isn’t signed in on this computer.',
  noRoom: 'This model needs more free memory than your computer has now.',
  ranLow: 'Your computer ran low on memory, so the model was stopped.',
  key: 'The service did not accept your key or sign-in.',
  other: 'The model could not answer.',
  cloud: 'Brandy Cloud could not answer.',
  cloudUsedUp: 'Your Brandy Cloud plan is used up for now.',
  cloudNoPlan: 'Brandy Cloud needs a plan.',
  cloudOut: 'This computer is no longer connected to Brandy Cloud.',
  noStart: 'The model did not start. See if it still works in Settings, AI model.',
};

const exactly = (details: string): TroubleKind | undefined => {
  const cloud = CLOUD_SAYS.exec(details);
  if (cloud) return CLOUD_KINDS[cloud[1]] ?? 'cloud';
  const computer = COMPUTER_SAYS.exec(details);
  if (computer) return COMPUTER_KINDS[computer[1]];
  const plan = PLAN_SAYS.exec(details);
  return (
    (details.includes(PLAN_OUT) ? 'key' : undefined) ??
    PLAN_KINDS[plan?.[1] ?? plan?.[2] ?? ''] ??
    (CLAUDE_SAYS.test(details) ? 'claudeOut' : undefined)
  );
};

export const smallerModel = (details: string) => COMPUTER_SAYS.exec(details)?.[2];

export interface Trouble {
  kind: TroubleKind;
  /** The service's own words, for someone who wants to know more. */
  details: string;
}

const textOf = (message: Message) => getTextAndImageContent(message).textContent.trim();

export function troubleOf(message: Message): Trouble | null {
  if (message.role !== 'assistant') return null;
  const text = textOf(message);
  for (const [kind, words] of Object.entries(ENGINE_SAYS)) {
    const details = words.exec(text)?.[1];
    if (details !== undefined) {
      return { kind: exactly(details) ?? (kind as TroubleKind), details };
    }
  }
  return null;
}

/** The engine often tries again by itself. Only what it ended with matters to the user. */
export function wasOvercome(messages: Message[], index: number, busy: boolean): boolean {
  const later = messages.slice(index + 1);
  const next = later.findIndex((message) => message.role === 'user' && textOf(message));
  if (next === -1 && busy) return true;
  return later
    .slice(0, next === -1 ? undefined : next)
    .some((message) => message.role === 'assistant');
}

/** The engine's own words for a chat that could not be opened mean nothing to people. */
export const whyNotOpened = (error: string): string =>
  /ACP initialize failed/.test(error)
    ? 'Claude could not start. Check the internet connection, then try again. If that doesn’t help, connect Claude once more in Settings, AI model.'
    : error;

const WRAPPING =
  /^(Authentication error|Request failed|Server error|Rate limit exceeded|Execution error|Endpoint not found \(404\)): |^Bad request \(400\): |^(Server error|Request failed with status|Resource not found)[^:]* at \S+: /;

/** Services often say it well themselves, such as "You are over your limit for today." */
export function plainReason(details: string): string | null {
  let reason = details;
  while (WRAPPING.test(reason)) reason = reason.replace(WRAPPING, '');
  reason = reason.replace(/ \([^()]*\)$/, '').trim();
  const sentence = /^[A-Z][^{}<>\n]{10,220}$/.test(reason) && !/https?:|::/.test(reason);
  return sentence ? reason.replace(/([^.!?])$/, '$1.') : null;
}
