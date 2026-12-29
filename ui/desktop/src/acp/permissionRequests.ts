import { useSyncExternalStore } from 'react';
import type {
  RequestPermissionRequest,
  RequestPermissionResponse,
} from '@agentclientprotocol/sdk/unstable';
import { dropAsks, wasAllowed } from '../components/brandy/asks';
import type { Permission } from '../types/permissions';
import { getToolResponses } from '../types/message';
import {
  acpChatSessionActions,
  acpChatSessionStore,
  acpPermissionUserInputRequestId,
} from './chatSessionStore';
import type { AcpPermissionRequest } from './permissionRequestTypes';

interface PendingPermissionRequest {
  request: RequestPermissionRequest;
  generation: string;
  resolve: (response: RequestPermissionResponse) => void;
}

const pendingRequests = new Map<string, PendingPermissionRequest>();

/** The tool calls of each session that wait for the user, oldest first. */
let waiting: Record<string, string[]> = {};
const NONE: string[] = [];
/** What the user said, by the generation of the question. */
const answers = new Map<string, Permission>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function tellListeners(): void {
  waiting = {};
  for (const { request } of pendingRequests.values()) {
    (waiting[request.sessionId] ??= []).push(request.toolCall.toolCallId);
  }
  listeners.forEach((listener) => listener());
}

export const useWaitingToolCalls = (sessionId: string): string[] =>
  useSyncExternalStore(subscribe, () => waiting[sessionId] ?? NONE);

export const usePermissionAnswer = (generation: string | undefined): Permission | undefined =>
  useSyncExternalStore(subscribe, () => (generation ? answers.get(generation) : undefined));

export async function requestAcpPermission(
  request: RequestPermissionRequest
): Promise<RequestPermissionResponse> {
  // When Claude's turn ends, the engine sends its questions a second time and waits for
  // nothing. A second answer would only make it cancel the turn.
  if (hasResult(request.sessionId, request.toolCall.toolCallId)) {
    return new Promise(() => {});
  }
  if (wasAllowed(request.toolCall.toolCallId)) {
    return permissionResponseForAction(request, 'allow_once');
  }

  const key = permissionRequestKey(request.sessionId, request.toolCall.toolCallId);
  const previous = pendingRequests.get(key);
  if (previous) {
    previous.resolve(cancelledPermissionResponse());
  }

  return new Promise<RequestPermissionResponse>((resolve) => {
    const permissionRequest: AcpPermissionRequest = {
      generation: globalThis.crypto.randomUUID(),
      request,
    };
    pendingRequests.set(key, { ...permissionRequest, resolve });
    acpChatSessionActions.applyPermissionRequest(permissionRequest);
    tellListeners();
    void window.electron.brandy.notify({
      kind: 'needs',
      title: 'An agent needs your OK',
      body: 'It waits until you allow the next step or stop it.',
      route: `/pair?resumeSessionId=${encodeURIComponent(request.sessionId)}`,
    });
  });
}

export function resolveAcpPermissionRequest(
  sessionId: string,
  toolCallId: string,
  generation: string | undefined,
  action: Permission
): boolean {
  const key = permissionRequestKey(sessionId, toolCallId);
  const pending = pendingRequests.get(key);
  if (!pending || !generation || pending.generation !== generation) {
    return false;
  }

  pendingRequests.delete(key);
  answers.set(generation, action);
  tellListeners();
  acpChatSessionActions.resolveUserInputRequest(
    sessionId,
    acpPermissionUserInputRequestId(toolCallId)
  );
  pending.resolve(permissionResponseForAction(pending.request, action));
  return true;
}

export function cancelAcpPermissionRequestsForSession(sessionId: string): void {
  dropAsks(sessionId);
  for (const [key, pending] of pendingRequests) {
    if (pending.request.sessionId === sessionId) {
      pendingRequests.delete(key);
      acpChatSessionActions.cancelPermissionRequest(
        sessionId,
        pending.request.toolCall.toolCallId,
        pending.generation
      );
      pending.resolve(cancelledPermissionResponse());
    }
  }
  tellListeners();
}

function permissionResponseForAction(
  request: RequestPermissionRequest,
  action: Permission
): RequestPermissionResponse {
  if (action === 'cancel') {
    return cancelledPermissionResponse();
  }

  const optionId = permissionOptionIdForAction(request, action);
  if (!optionId) {
    return cancelledPermissionResponse();
  }

  return {
    outcome: {
      outcome: 'selected',
      optionId,
    },
  };
}

function permissionOptionIdForAction(
  request: RequestPermissionRequest,
  action: Permission
): string | undefined {
  const kind = permissionOptionKindForAction(action);
  if (!kind) {
    return undefined;
  }

  return request.options.find((candidate) => candidate.kind === kind)?.optionId;
}

function permissionOptionKindForAction(action: Permission) {
  switch (action) {
    case 'allow_once':
      return 'allow_once';
    case 'always_allow':
      return 'allow_always';
    case 'deny_once':
      return 'reject_once';
    case 'always_deny':
      return 'reject_always';
    case 'cancel':
      return undefined;
  }
}

function cancelledPermissionResponse(): RequestPermissionResponse {
  return {
    outcome: {
      outcome: 'cancelled',
    },
  };
}

function hasResult(sessionId: string, toolCallId: string): boolean {
  const messages = acpChatSessionStore.getSnapshot(sessionId)?.messages ?? [];
  return messages.some((message) => getToolResponses(message).some(({ id }) => id === toolCallId));
}

function permissionRequestKey(sessionId: string, toolCallId: string): string {
  return `${sessionId}\u0000${toolCallId}`;
}
