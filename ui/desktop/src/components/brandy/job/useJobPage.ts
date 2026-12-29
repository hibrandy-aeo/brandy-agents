import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Message } from '../../../types/message';
import type { WorkflowRun } from '../workflows/types';
import {
  finalDocument,
  headingOf,
  isLong,
  stepDocuments,
  toDocument,
  type JobDocument,
} from './documents';

/** Which document is open beside the conversation. A workflow follows its newest one. */
export function useJobPage({
  run,
  automation,
  messages,
  busy,
  agent,
}: {
  run: WorkflowRun | undefined;
  /** The name of the automation that made this job while nobody watched. */
  automation: string | undefined;
  messages: Message[];
  busy: boolean;
  agent: string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  /** The newest document when the user closed the page. The next one opens it again. */
  const [closed, setClosed] = useState<string | null>(null);
  const open = useCallback((messageId: string) => setPicked(messageId), []);

  const steps = useMemo(() => (run ? stepDocuments(run, messages) : []), [run, messages]);

  // When the workflow stops for the user, it asks about its newest document.
  useEffect(() => setPicked(null), [run?.status]);

  const pickedDocument = useMemo((): JobDocument | undefined => {
    const message = picked && messages.find(({ id }) => id === picked);
    if (!message) return undefined;
    const document = toDocument(message, '', agent);
    return { ...document, title: headingOf(document.text) ?? 'Document' };
  }, [picked, messages, agent]);

  // People open the result of an automation to read it, so it is there right away.
  const outcome = useMemo(() => {
    const document = automation && !busy ? finalDocument(messages, automation, agent) : undefined;
    return document && isLong(document.text) ? document : undefined;
  }, [automation, busy, messages, agent]);

  const newest =
    steps.findLast((item) => item && isLong(item.text)) ??
    (busy ? undefined : steps.findLast(Boolean)) ??
    outcome;
  const document =
    steps.find((item) => item && item.messageId === picked) ??
    pickedDocument ??
    (newest?.messageId === closed ? undefined : newest);

  const close = () => {
    setPicked(null);
    setClosed(newest?.messageId ?? null);
  };

  const writing =
    busy &&
    !!document &&
    messages.findLast(({ role }) => role === 'assistant')?.id === document.messageId;

  return {
    steps,
    document,
    writing,
    /** The document of the step that waits for the user. */
    current: run && !!document && steps[run.current]?.messageId === document.messageId,
    open,
    close,
  };
}
