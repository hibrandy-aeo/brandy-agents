import { useMemo } from 'react';
import { useWaitingToolCalls } from '../../../acp/permissionRequests';
import { getAnyToolConfirmationData, type Message } from '../../../types/message';
import ToolApprovalButtons from '../../ToolApprovalButtons';
import { ToolCallArguments } from '../../ToolCallArguments';
import { Icon } from '../ui';
import { toolLine } from './toolLine';

/** What the agent may only do after the user says yes. It stays in view, right above the message box. */
export function Question({
  sessionId,
  agent,
  messages,
}: {
  sessionId: string;
  agent: string;
  messages: Message[];
}) {
  const waiting = useWaitingToolCalls(sessionId);
  const questions = useMemo(
    () =>
      waiting.flatMap(
        (id) =>
          messages.map(getAnyToolConfirmationData).findLast((question) => question?.id === id) ?? []
      ),
    [waiting, messages]
  );
  const [question] = questions;
  if (!question) return null;

  const { generation, id, toolName, arguments: args, prompt } = question;
  const { icon, ask, via } = toolLine(toolName, args);
  return (
    <section className="b-question" aria-label="Needs your OK" aria-live="polite">
      <header>
        <Icon name={icon} className="b-s" />
        <h2>
          {agent || 'Brandy'} wants to {ask}
          {via && ` in ${via}`}
        </h2>
        {questions.length > 1 && <small>1 of {questions.length} questions</small>}
      </header>
      {prompt && <p>{prompt}</p>}
      {Object.keys(args).length > 0 && <ToolCallArguments key={id} args={args} />}
      <ToolApprovalButtons
        key={generation}
        data={{ generation, id, prompt: prompt ?? undefined, sessionId }}
      />
    </section>
  );
}
