import { useSyncExternalStore } from 'react';
import { methods } from '@agentclientprotocol/sdk';
import { getAcpClient } from '../../acp/acpConnection';

export type AccessLevel = 'approve' | 'smart_approve' | 'auto';

export const ACCESS_LEVELS: { id: AccessLevel; label: string; description: string }[] = [
  {
    id: 'approve',
    label: 'Asks every time',
    description:
      'Agents wait for your OK before they use a tool. Looking things up and saving files in your folder need none.',
  },
  {
    id: 'smart_approve',
    label: 'Asks before changes',
    description: 'Agents read and look things up alone. They ask before they change something.',
  },
  {
    id: 'auto',
    label: 'Works without asking',
    description: 'Agents finish the job alone and only stop at your guardrails.',
  },
];

export const isAccessLevel = (value: unknown): value is AccessLevel =>
  ACCESS_LEVELS.some((level) => level.id === value);

/** Each chat keeps its own level. The backend reports it when a chat starts or opens. */
const levels = new Map<string, AccessLevel>();
const listeners = new Set<() => void>();

export function rememberSessionAccess(sessionId: string, mode: unknown): void {
  if (!isAccessLevel(mode) || levels.get(sessionId) === mode) return;
  levels.set(sessionId, mode);
  listeners.forEach((listener) => listener());
}

export function useSessionAccess(sessionId: string | null): AccessLevel | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (sessionId ? levels.get(sessionId) : undefined)
  );
}

export async function setSessionAccess(sessionId: string, level: AccessLevel): Promise<void> {
  const client = await getAcpClient();
  await client.connection.agent.request(methods.agent.session.setMode, {
    sessionId,
    modeId: level,
  });
  rememberSessionAccess(sessionId, level);
}
