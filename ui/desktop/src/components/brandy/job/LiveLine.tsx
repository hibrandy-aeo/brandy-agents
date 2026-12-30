import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChatState } from '../../../types/chatState';
import type { Message } from '../../../types/message';
import type { LocalLive } from '../../../brandy/api';
import { modelName } from '../modelNames';
import { tryCard, useComputer, useLocalLive } from '../models/computer';
import { fasterThan } from '../models/suggested';
import { sayDoing, useStatus } from '../threads/status';
import { Spark } from '../ui';
import { doingNow, elapsed, stepNow } from './doing';
import { useSearching } from './webSearches';

const SAYS: Record<ChatState, string> = {
  [ChatState.Idle]: '',
  [ChatState.LoadingConversation]: 'Opening the conversation',
  [ChatState.Thinking]: 'Thinking',
  [ChatState.Streaming]: 'Working on it',
  [ChatState.WaitingForUserInput]: 'Waiting for your answer',
  [ChatState.Compacting]: 'Making room by summing up what was said so far',
  [ChatState.RestartingAgent]: 'Starting again',
};

const SHOW_TIME_AFTER = 3_000;
const SHOW_HELP_AFTER = 15_000;
/** From a fast disk even a large model is there by now. */
const SLOW_DISK_AFTER = 40_000;

const localLine = ({ model, doing, share }: LocalLive) => {
  const what = doing === 'waking' ? `Waking up ${modelName(model)}` : 'Reading your request';
  const percent = Math.round(share * 100);
  return percent > 0 ? `${what}, ${percent}%` : what;
};

/** Time since the user asked, or since this appeared when the app does not know that. */
function useElapsed(sessionId: string, running: boolean): number {
  const since = useStatus(sessionId)?.since ?? 0;
  const [now, setNow] = useState(Date.now);
  const [appeared] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now - (since || appeared);
}

/** What is happening right now, at the end of the conversation. */
export function LiveLine({
  sessionId,
  chatState,
  messages,
  message,
  writing = false,
  online = false,
}: {
  sessionId: string;
  chatState: ChatState;
  messages: Message[];
  message?: string;
  /** The answer goes to the page beside the conversation. */
  writing?: boolean;
  /** A model on this computer can still be loading for what was asked before the model was changed. */
  online?: boolean;
}) {
  const searching = useSearching(sessionId);
  const now = useLocalLive();
  const local = !online && now?.session === sessionId ? now : null;
  // It reads the request, then writes the first tool call without a word of it here.
  const [hadModel, setHadModel] = useState(false);
  if (local && !hadModel) setHadModel(true);
  const computer = useComputer();
  const faster = local && computer && fasterThan(local.model, computer);
  const navigate = useNavigate();
  const working = chatState !== ChatState.WaitingForUserInput;
  const time = useElapsed(sessionId, working);
  const doing = useMemo(() => doingNow(messages), [messages]);

  // The engine keeps this up until the first word, also while another job has the model.
  const reading = message?.startsWith('Loading local model');
  const makingRoom = message?.startsWith('Compacting the conversation');

  const text = (() => {
    if (!working) return SAYS[chatState];
    if (writing) return 'Writing the document';
    if (local) return localLine(local);
    if (reading) return hadModel ? 'Working on it' : 'Waiting for the model on this computer';
    if (makingRoom) return SAYS[ChatState.Compacting];
    return searching ?? doing ?? (message || SAYS[chatState]);
  })();

  // The checklist is right above this line. Elsewhere its step says more than "Working on it".
  const step = useMemo(() => stepNow(messages), [messages]);
  const elsewhere = (text === SAYS[chatState] && step) || text;
  useEffect(() => {
    if (working) sayDoing(sessionId, elsewhere);
  }, [sessionId, working, elsewhere]);

  return (
    <div className="b-live" role="status" data-testid="loading-indicator">
      <p>
        {working && <Spark className="b-at-work" />}
        <span>{text}</span>
        {working && time >= SHOW_TIME_AFTER && <time aria-hidden="true">{elapsed(time)}</time>}
      </p>
      {(local || reading) && time >= SHOW_HELP_AFTER && (
        <small>
          The first step takes the longest. You can do other things.
          {local?.doing === 'waking' && time >= SLOW_DISK_AFTER && (
            <> From a hard disk a model takes a few minutes to load, from an SSD only seconds.</>
          )}
          {local?.offCard && (
            <>
              <br />
              This model did not work on your graphics card, so it runs on the processor. That is
              slower.{' '}
              <button type="button" className="b-link" onClick={() => void tryCard(local.model)}>
                Try the graphics card again
              </button>
            </>
          )}
          {faster && !local?.offCard && (
            <>
              <br />
              {faster.name} would be about {faster.times} times faster on this computer.{' '}
              <button
                type="button"
                className="b-link"
                onClick={() => navigate('/settings?section=local')}
              >
                Change model
              </button>
            </>
          )}
        </small>
      )}
    </div>
  );
}
