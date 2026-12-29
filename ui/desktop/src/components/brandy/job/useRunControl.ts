import { useCallback, useEffect, useRef } from 'react';
import { ChatState } from '../../../types/chatState';
import type { Message } from '../../../types/message';
import type { NoticeKind } from '../../../utils/settings';
import { parseStepMessage } from '../workflows/compile';
import { patchRun, useRun } from '../workflows/store';
import type { WorkflowRun } from '../workflows/types';
import { textOf } from './documents';
import { isAnswer } from './unanswered';

/** Has the step that was sent last been sent, and has the agent answered it? */
export function stepState(
  run: Pick<WorkflowRun, 'current'>,
  messages: Message[]
): 'unsent' | 'open' | 'answered' {
  const sentAt = messages.findLastIndex(
    (message) =>
      message.role === 'user' && parseStepMessage(textOf(message))?.number === run.current + 1
  );
  if (sentAt === -1) return 'unsent';
  // Tool results come back as their own messages, so the agent's words need not be the last one.
  return messages.slice(sentAt + 1).some(isAnswer) ? 'answered' : 'open';
}

/** How long the job must sit still before we decide what happened. */
const SETTLE_MS = 700;
const GIVE_UP_MS = 20000;

const tell = (run: WorkflowRun, kind: NoticeKind, title: string, body: string) =>
  window.electron.brandy.notify({
    kind,
    title,
    body,
    route: `/pair?resumeSessionId=${encodeURIComponent(run.sessionId)}`,
  });

/**
 * Runs the workflow of a job. It sends each step when the one before is answered and
 * stops where the workflow asks for the user's OK.
 */
export function useRunControl({
  sessionId,
  chatState,
  messages,
  submit,
  stop,
}: {
  sessionId: string;
  chatState: ChatState;
  messages: Message[];
  submit: (text: string) => void;
  stop: () => void;
}) {
  const run = useRun(sessionId);
  const sent = useRef<string | null>(null);
  const busy = chatState !== ChatState.Idle;
  const state = run ? stepState(run, messages) : 'unsent';

  const send = useCallback(
    (target: WorkflowRun, index: number) => {
      const key = `${target.sessionId}:${index}:${messages.length}`;
      if (sent.current === key) return;
      sent.current = key;
      void patchRun(target.sessionId, { current: index, status: 'running' });
      submit(target.messages[index]);
    },
    [messages.length, submit]
  );

  const advance = useCallback(
    (target: WorkflowRun) => {
      const next = target.current + 1;
      if (next < target.steps.length) return send(target, next);
      void patchRun(target.sessionId, { status: 'done', finishedAt: new Date().toISOString() });
      void tell(
        target,
        'done',
        `${target.name} is done`,
        `All ${target.steps.length} steps are finished.`
      );
    },
    [send]
  );

  useEffect(() => {
    if (!run || run.status !== 'running' || busy) return;
    const step = run.steps[run.current];
    const timer = setTimeout(
      () => {
        if (state !== 'answered') {
          void patchRun(run.sessionId, { status: 'stuck' });
          void tell(run, 'needs', `${run.name} needs you`, `“${step.title}” did not finish.`);
        } else if (step.approve && run.current + 1 < run.steps.length) {
          void patchRun(run.sessionId, { status: 'waiting' });
          void tell(
            run,
            'needs',
            `${run.name} waits for your OK`,
            `“${step.title}” is ready to read.`
          );
        } else advance(run);
      },
      state === 'answered' ? SETTLE_MS : state === 'open' ? SETTLE_MS * 4 : GIVE_UP_MS
    );
    return () => clearTimeout(timer);
  }, [run, busy, state, advance]);

  if (!run) return null;
  const settled = state === 'answered' && run.status !== 'running';
  return {
    run,
    busy,
    finished: run.status === 'done' ? run.steps.length : run.current + (settled ? 1 : 0),
    goOn: () => advance(run),
    retry: () => send(run, run.current),
    skip: () => send(run, run.current + 1),
    resume: () => (state === 'answered' ? advance(run) : send(run, run.current)),
    halt: () => {
      void patchRun(run.sessionId, { status: 'stopped' });
      if (busy) stop();
    },
  };
}

export type RunControl = NonNullable<ReturnType<typeof useRunControl>>;
