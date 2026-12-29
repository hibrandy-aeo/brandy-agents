import { useNavigate } from 'react-router';
import { AppEvents } from '../../../constants/events';
import { useAcpChatSessionSnapshot } from '../../../acp/chatSessionStore';
import type { CloudState } from '../../../brandy/api';
import { manageUsage, useChatGptUse } from '../models/chatgpt';
import { CLOUD, nextDate, openPage, useCloud } from '../models/cloud';
import { Btn } from '../ui';
import type { ModelWish } from './ModelMenu';
import { resets } from '../usage/limits';
import { LOCAL_PROVIDER, modelName } from '../modelNames';
import { plainReason, smallerModel, WHAT_WENT_WRONG, type Trouble } from './trouble';

type Way = [string, string | (() => void)];

interface Words {
  next: string;
  go?: Way;
}

type CloudKind = Extract<Trouble['kind'], `cloud${string}`>;
type MemoryKind = 'noRoom' | 'ranLow';

const WORDS: Record<Exclude<Trouble['kind'], CloudKind | MemoryKind>, Words> = {
  room: {
    next: 'Start a new thread, or choose a model with more room.',
    go: ['Start a new thread', '/pair'],
  },
  line: {
    next: 'Check your internet connection, then send your message again.',
  },
  refused: {
    next: 'Start a new thread and ask it in another way.',
    go: ['Start a new thread', '/pair'],
  },
  limit: {
    next: 'Your ChatGPT plan, or the limit you set for this app, is used up for now. Choose another model and send your message again, or wait.',
    go: ['Manage usage', manageUsage],
  },
  signedOut: {
    next: 'Connect your plan again, then send your message again.',
    go: ['Connect ChatGPT', '/settings?section=models'],
  },
  notInPlan: {
    next: 'Try another account, or choose another service.',
    go: ['Open model settings', '/settings?section=models'],
  },
  claudeOut: {
    next: 'Connect your Claude plan again, then send your message again.',
    go: ['Connect Claude', '/settings?section=models'],
  },
  key: {
    next: 'Connect the service again, then send your message again.',
    go: ['Open model settings', '/settings?section=models'],
  },
  other: {
    next: 'Send your message again, or choose another model.',
  },
};

/** No internet is involved: the program with the model was closed or did not start. */
const STOPPED_HERE: Words = {
  next: 'It runs on this computer and has stopped. Send your message again to start it.',
};

/** Brandy Cloud is never the only way: a model on this computer can take over. */
function cloudWords(
  kind: CloudKind,
  now: CloudState | null,
  openModels: (connect?: string) => void
): Words {
  const another: Way = ['Choose another model', () => openModels()];
  switch (kind) {
    case 'cloudUsedUp':
      return {
        next: `${now?.plan ? `${nextDate(now.plan)}. ` : ''}Go on with a free model on this computer until then.`,
        go: another,
      };
    case 'cloudNoPlan':
      return {
        next: 'Look at the plans, or choose a free model on this computer below.',
        go: now?.plansPage ? ['See the plans', () => openPage(now.plansPage)] : another,
      };
    case 'cloudOut':
      return {
        next: 'Connect it again, then send your message again.',
        go: ['Connect Brandy Cloud', () => openModels(CLOUD)],
      };
    default:
      return {
        next: 'Send your message again, or go on with another model.',
        go: another,
      };
  }
}

const CLOSE = 'Close a large program, such as a browser with many tabs';

function memoryWords(
  { kind, details }: Trouble,
  choose: (wish: Partial<ModelWish>) => void
): Words {
  const smaller = smallerModel(details);
  const why = kind === 'noRoom' ? `${plainReason(details) ?? ''} ` : '';
  return smaller
    ? {
        next: `${why}${CLOSE}, or go on with a smaller model. Then send your message again.`,
        go: [`Use ${modelName(smaller)}`, () => choose({ use: smaller })],
      }
    : {
        next: `${why}${CLOSE}, or choose another model. Then send your message again.`,
        go: ['Choose another model', () => choose({})],
      };
}

/** Only what ChatGPT itself reported. The limit may also be one that the user set for this app. */
function StartsAgain({ sessionId }: { sessionId: string }) {
  const limits = useChatGptUse(sessionId)?.limits ?? [];
  return limits
    .filter(({ used, resetsAt }) => used >= 100 && resetsAt && Date.parse(resetsAt) > Date.now())
    .map(({ name, resetsAt }) => `Your ${name} ${resets(resetsAt!)}.`)
    .join(' ');
}

const isAboutMemory = (kind: Trouble['kind']): kind is MemoryKind =>
  kind === 'noRoom' || kind === 'ranLow';
const isCloud = (kind: Trouble['kind']): kind is CloudKind => kind.startsWith('cloud');

/** Takes the place of the engine's own error text in the conversation. */
export function TroubleNote({ trouble, sessionId }: { trouble: Trouble; sessionId: string }) {
  const navigate = useNavigate();
  const cloud = useCloud();
  const provider = useAcpChatSessionSnapshot(sessionId)?.session?.provider_name ?? '';
  const { kind, details } = trouble;
  const choose = (wish: Partial<ModelWish>) =>
    window.dispatchEvent(
      new CustomEvent<ModelWish>(AppEvents.CHOOSE_MODEL, { detail: { sessionId, ...wish } })
    );
  const { next, go } = isCloud(kind)
    ? cloudWords(kind, cloud, (connect) => choose({ connect }))
    : isAboutMemory(kind)
      ? memoryWords(trouble, choose)
      : kind === 'line' && provider === LOCAL_PROVIDER
        ? STOPPED_HERE
        : WORDS[kind];
  const reason = ['other', 'cloud'].includes(kind) ? plainReason(details) : null;
  return (
    <div className="b-row b-trouble" role="status">
      <p>
        <b>{WHAT_WENT_WRONG[kind]}</b> {reason ?? next}{' '}
        {kind === 'limit' && <StartsAgain sessionId={sessionId} />}
      </p>
      {go && (
        <span className="b-trouble-go">
          <Btn look="ink" onClick={() => (typeof go[1] === 'string' ? navigate(go[1]) : go[1]())}>
            {go[0]}
          </Btn>
          {kind === 'limit' && <Btn onClick={() => choose({})}>Choose another model</Btn>}
        </span>
      )}
      <details>
        <summary>Details</summary>
        <p>{details}</p>
      </details>
    </div>
  );
}
