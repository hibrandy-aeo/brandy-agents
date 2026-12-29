import { useSyncExternalStore } from 'react';
import { methods } from '@agentclientprotocol/sdk/unstable';
import { getAcpClient } from './acpConnection';

export interface Thinking {
  levels: { id: string; name: string }[];
  level: string;
}

const bySession = new Map<string, Thinking>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

interface Option {
  id?: unknown;
  currentValue?: unknown;
  options?: { value: string; name: string }[];
}

/** The engine tells with every change how hard the model of a chat can think, and how hard it does. */
export function rememberThinking(sessionId: string, configOptions: unknown): void {
  if (!Array.isArray(configOptions)) return;
  const option = (configOptions as Option[]).find(({ id }) => id === 'thinking_effort');
  if (!option?.options) return;
  bySession.set(sessionId, {
    levels: option.options.map(({ value, name }) => ({ id: value, name })),
    level: String(option.currentValue ?? ''),
  });
  listeners.forEach((listener) => listener());
}

export const useThinking = (sessionId: string | null): Thinking | null =>
  useSyncExternalStore(subscribe, () => (sessionId && bySession.get(sessionId)) || null);

export async function setThinking(sessionId: string, level: string): Promise<void> {
  const client = await getAcpClient();
  const { configOptions } = await client.connection.agent.request(
    methods.agent.session.setConfigOption,
    { sessionId, configId: 'thinking_effort', value: level }
  );
  rememberThinking(sessionId, configOptions);
}
