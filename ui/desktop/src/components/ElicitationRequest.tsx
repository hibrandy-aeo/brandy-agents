import { useEffect, useRef, useState } from 'react';
import type { ActionRequired } from '../types/message';
import { AnswerForm, type AnswerSchema } from './brandy/job/AnswerForm';
import { sourceName } from './brandy/tools/sourceName';
import { Btn } from './brandy/ui';

const ELICITATION_TIMEOUT_SECONDS = 300;

interface ElicitationRequestProps {
  isCancelledMessage: boolean;
  isClicked: boolean;
  actionRequiredContent: ActionRequired & { type: 'actionRequired' };
  /** Sends the answer, or null when the user does not want to give one. */
  onSubmit: (elicitationId: string, answer: Record<string, unknown> | null) => Promise<boolean>;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function ElicitationRequest({
  isCancelledMessage,
  isClicked,
  actionRequiredContent,
  onSubmit,
}: ElicitationRequestProps) {
  const [sent, setSent] = useState<'answer' | 'refusal' | null>(null);
  const [tooLate, setTooLate] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(ELICITATION_TIMEOUT_SECONDS);
  const startTimeRef = useRef(Date.now());
  const open = !sent && !isClicked && !isCancelledMessage;

  useEffect(() => {
    if (!open) return;

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      const remaining = Math.max(0, ELICITATION_TIMEOUT_SECONDS - elapsed);
      setTimeRemaining(remaining);

      if (remaining === 0) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [open]);

  if (actionRequiredContent.data.actionType !== 'elicitation') {
    return null;
  }

  const { id: elicitationId, message, requested_schema, requester } = actionRequiredContent.data;
  const heading = (
    <p className="b-tool-t">
      Question from <bdi>{requester ? sourceName(requester) : 'an unknown tool'}</bdi>
    </p>
  );

  const send = async (answer: Record<string, unknown> | null) => {
    setSent(answer ? 'answer' : 'refusal');
    setTooLate(false);
    try {
      if (await onSubmit(elicitationId, answer)) return;
    } catch (error) {
      console.error('Error submitting elicitation response:', error);
    }
    setSent(null);
    setTooLate(true);
  };

  const outcome =
    isClicked || sent === 'answer'
      ? 'Answered'
      : isCancelledMessage || sent === 'refusal'
        ? 'Not answered'
        : timeRemaining === 0
          ? 'Time ran out for this question. Ask the agent to try again.'
          : null;

  if (outcome) {
    return (
      <div className="b-tool">
        <div className="b-tool-in">
          {heading}
          <p className="b-dim">{outcome}</p>
        </div>
      </div>
    );
  }

  const schema = (requested_schema ?? {}) as AnswerSchema;
  const refuse = <Btn onClick={() => void send(null)}>Don’t answer</Btn>;

  return (
    <div className="b-tool b-asks">
      <div className="b-tool-in">
        {heading}
        <p>{message || 'The tool needs more information.'}</p>
        {Object.keys(schema.properties ?? {}).length > 0 ? (
          <AnswerForm schema={schema} onAnswer={(answer) => void send(answer)}>
            {refuse}
          </AnswerForm>
        ) : (
          <div className="b-act">
            <Btn look="primary" onClick={() => void send({})}>
              Accept
            </Btn>
            {refuse}
          </div>
        )}
        {tooLate && <p role="alert">This question is over. Ask the agent to try again.</p>}
        <p className="b-dim">Waits another {formatTime(timeRemaining)} for your answer</p>
      </div>
    </div>
  );
}
