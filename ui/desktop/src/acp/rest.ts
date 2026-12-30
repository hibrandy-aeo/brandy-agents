import { methods, type ClientContext } from '@agentclientprotocol/sdk/unstable';
import { toastMissingTools } from '../toasts';
import type { ExtensionLoadResult } from '../types/extensions';
import { isAcpNotFound } from './errors';

export type GooseAgent = Pick<ClientContext, 'request' | 'notify'>;
type Ask = (method: string, params?: unknown, options?: unknown) => Promise<unknown>;

const { new: start, load, prompt, close, delete: remove } = methods.agent.session;
const INFO = '_goose/unstable/session/info';

interface ChatInfo {
  session: { cwd: string; _meta?: { sessionType?: string; goose?: { activeRunId?: string } } };
}

interface OpenChat {
  requests: number;
  usedAt: number;
  prompted: boolean;
}

/** The chats the engine keeps helper programs for. */
const open = new Map<string, OpenChat>();
const resting = new Set<string>();
const waking = new Map<string, Promise<void>>();
const talking = new Set<string>();
/**
 * The engine refuses the id of a closed chat until that chat is loaded, also after it was deleted.
 * It gives the id of a deleted chat to the next new one, which is then refused from the start.
 */
const refused = new Set<string>();
let ask: Ask;

/** The engine sends the end of the conversation again, which is on screen already. */
export const isWaking = (id: string) => waking.has(id);

/** A spoken conversation goes on without any request. */
export const setTalking = (id: string, on: boolean) => (on ? talking.add(id) : talking.delete(id));

const touch = (id: string): OpenChat => {
  const chat = open.get(id) ?? { requests: 0, usedAt: 0, prompted: false };
  chat.usedAt = Date.now();
  open.set(id, chat);
  return chat;
};

const infoOf = async (id: string) => ((await ask(INFO, { sessionId: id })) as ChatInfo).session;

async function openAgain(id: string): Promise<void> {
  const { cwd } = await infoOf(id);
  const answer = (await ask(load, {
    sessionId: id,
    cwd,
    mcpServers: [],
    _meta: { replayTail: 1 },
  })) as { _meta?: { extensionResults?: ExtensionLoadResult[] } };
  resting.delete(id);
  refused.delete(id);
  touch(id);
  toastMissingTools(answer._meta?.extensionResults);
}

export function wake(id: string): Promise<void> {
  if (!resting.has(id)) return Promise.resolve();
  const opening = waking.get(id) ?? openAgain(id).finally(() => waking.delete(id));
  waking.set(id, opening);
  return opening;
}

/** Closing a chat stops its work, also what another window or an automation does in it. */
async function hasWork(id: string, { prompted }: OpenChat): Promise<boolean> {
  const { _meta: meta } = await infoOf(id);
  return !!meta?.goose?.activeRunId || (meta?.sessionType === 'scheduled' && !prompted);
}

/** Closes the chats that were quiet for longer than `patience` says, and tells how many. */
export async function restQuiet(patience: (id: string) => number): Promise<number> {
  const isQuiet = (id: string, { requests, usedAt }: OpenChat) =>
    requests === 0 && !talking.has(id) && Date.now() - usedAt >= patience(id);

  const closed = [...open].map(async ([id, chat]) => {
    if (!isQuiet(id, chat) || (await hasWork(id, chat)) || !isQuiet(id, chat)) return 0;
    open.delete(id);
    resting.add(id);
    refused.add(id);
    await ask(close, { sessionId: id });
    return 1;
  });
  const counts = await Promise.all(closed.map((one) => one.catch(() => 0)));
  return counts.reduce<number>((sum, count) => sum + count, 0);
}

/** Makes a chat that rests wake up by itself as soon as something is asked of it. */
export function withRest(agent: GooseAgent): GooseAgent {
  const send = agent.request.bind(agent) as Ask;
  ask = send;
  resting.clear();
  waking.clear();
  refused.clear();

  const request: Ask = async (method, params, options) => {
    const { sessionId } = (params ?? {}) as { sessionId?: string };
    if (method === start) {
      const answer = (await send(method, params, options)) as { sessionId: string };
      touch(answer.sessionId);
      if (refused.has(answer.sessionId)) resting.add(answer.sessionId);
      return answer;
    }
    if (!sessionId || method === INFO) return send(method, params, options);
    if (method === close || method === remove) {
      open.delete(sessionId);
      resting.delete(sessionId);
      if (method === close) refused.add(sessionId);
      return send(method, params, options);
    }

    await waking.get(sessionId);
    const chat = touch(sessionId);
    chat.requests++;
    try {
      const answer = await send(method, params, options);
      if (method === load) {
        resting.delete(sessionId);
        refused.delete(sessionId);
      }
      return answer;
    } catch (error) {
      if (!resting.has(sessionId) || !isAcpNotFound(error)) throw error;
      await wake(sessionId);
      return await send(method, params, options);
    } finally {
      chat.requests--;
      chat.usedAt = Date.now();
      chat.prompted ||= method === prompt;
    }
  };
  return { request: request as GooseAgent['request'], notify: agent.notify.bind(agent) };
}
