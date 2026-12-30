import { Fragment, memo, startTransition, useEffect, useMemo, useState } from 'react';
import { isEqual } from 'lodash';
import { defineMessages, useIntl } from '../i18n';
import GooseMessage from './GooseMessage';
import UserMessage from './UserMessage';
import {
  SystemNotificationInline,
  getInlineSystemNotification,
  isSumUpTalk,
} from './context_management/SystemNotificationInline';
import {
  CreditsExhaustedNotification,
  getCreditsExhaustedNotification,
} from './context_management/CreditsExhaustedNotification';
import {
  getToolRequests,
  type ImageData,
  type Message,
  type NotificationEvent,
  type SystemNotificationContent,
  type ToolResponseMessageContent,
} from '../types/message';
import { chatCards, onlyToolResponses, startsTurn, type TurnCards } from './brandy/cards/cards';
import { ChecklistCard } from './brandy/cards/ChecklistCard';
import { hasCards, TurnEnd } from './brandy/cards/TurnEnd';
import { dayLine, sameDay } from './brandy/days';
import { textOf } from './brandy/job/documents';
import { toolLine } from './brandy/job/toolLine';
import { Face, Icon } from './brandy/ui';
import { troubleOf, wasOvercome } from './brandy/job/trouble';
import { TroubleNote } from './brandy/job/TroubleNote';
import { engineGaveUp } from './brandy/job/unanswered';
import { parseUpdate } from './brandy/threads/update';
import { useThreadNotes } from './brandy/workflows/store';
import { agentLabel, parseStepMessage } from './brandy/workflows/compile';
import { getModelDisplayName } from './settings/models/predefinedModelsUtils';
import {
  deriveMessageRowContexts,
  type InferenceModel,
  inferenceModel,
  isModelChange,
  type MessageRowContext,
} from './messageRowContext';

const i18n = defineMessages({
  modelChanged: {
    id: 'messageList.modelChanged',
    defaultMessage: 'The model changed from {previousModel} to {currentModel}.',
  },
  requestedModel: {
    id: 'messageList.requestedModel',
    defaultMessage: '{model}',
  },
  hiddenMessages: {
    id: 'messageList.hiddenMessages',
    defaultMessage: '{count, plural, one {# message hidden} other {# messages hidden}}',
  },
  showAllMessages: {
    id: 'messageList.showAllMessages',
    defaultMessage: 'Show all',
  },
});

const emptyToolCallNotifications = new Map<string, NotificationEvent[]>();
const emptyAppend = () => {};
const HEAD_MESSAGE_COUNT = 20;
const TAIL_MESSAGE_COUNT = 200;
/** What fits on the screen. A long conversation shows this at once and the rest a moment later. */
const FIRST_MESSAGE_COUNT = 24;
const MESSAGE_DISPLAY_LIMIT = HEAD_MESSAGE_COUNT + TAIL_MESSAGE_COUNT;

function getSystemNotification(message: Message): SystemNotificationContent | undefined {
  return getCreditsExhaustedNotification(message) ?? getInlineSystemNotification(message);
}

function renderSystemNotification(notification: SystemNotificationContent) {
  switch (notification.notificationType) {
    case 'creditsExhausted':
      return <CreditsExhaustedNotification notification={notification} />;
    case 'inlineMessage':
      return <SystemNotificationInline notification={notification} />;
    default:
      return null;
  }
}

interface MessageRowProps {
  append: (value: string) => void;
  isStreaming: boolean;
  /** The agent has not finished this turn yet, so a tool without an answer still runs. */
  inWork: boolean;
  isUser: boolean;
  message: Message;
  modelChangeMessage: string | null;
  onMessageUpdate?: (
    messageId: string,
    newContent: string,
    editType: 'fork' | 'edit',
    retainedImages: ImageData[]
  ) => void;
  rowContext: MessageRowContext;
  sessionId: string;
  submitElicitationResponse?: (
    elicitationId: string,
    userData: Record<string, unknown> | null
  ) => Promise<boolean>;
  toolNotifications: readonly (NotificationEvent[] | undefined)[];
  /** The tool calls that a card stands for. */
  covered: readonly string[];
}

function MessageRowComponent({
  append,
  isStreaming,
  inWork,
  isUser,
  message,
  modelChangeMessage,
  onMessageUpdate,
  rowContext,
  sessionId,
  submitElicitationResponse,
  toolNotifications,
  covered,
}: MessageRowProps) {
  const notification = getSystemNotification(message);

  if (notification) {
    return (
      <div className="b-row" data-testid="message-container">
        {renderSystemNotification(notification)}
      </div>
    );
  }

  return (
    <Fragment>
      {modelChangeMessage && (
        <SystemNotificationInline
          notification={{
            msg: modelChangeMessage,
            notificationType: 'inlineMessage',
          }}
        />
      )}
      <div className="b-row" data-testid="message-container">
        {isUser ? (
          <UserMessage message={message} onMessageUpdate={onMessageUpdate} />
        ) : (
          <GooseMessage
            sessionId={sessionId}
            message={message}
            toolStates={rowContext.toolStates}
            toolNotifications={toolNotifications}
            covered={covered}
            toolConfirmationShownInline={rowContext.toolConfirmationShownInline}
            append={append}
            isStreaming={isStreaming}
            inWork={inWork}
            submitElicitationResponse={submitElicitationResponse}
          />
        )}
      </div>
    </Fragment>
  );
}

const MessageRow = memo(MessageRowComponent, isEqual);

const hasFailed = (response: ToolResponseMessageContent | undefined): boolean => {
  const result = response?.toolResult as { status?: string; value?: { isError?: boolean } };
  return result?.status === 'error' || !!result?.value?.isError;
};

const hasAppView = (value: unknown): boolean =>
  !!(value as { value?: { _meta?: { ui?: { resourceUri?: string } } } } | undefined)?.value?._meta
    ?.ui?.resourceUri;

/** A row that only shows tools at work, with nothing in it the user still has to see. */
function isQuietWork(message: Message, { toolStates }: MessageRowContext): boolean {
  return (
    message.role === 'assistant' &&
    !textOf(message) &&
    getToolRequests(message).length > 0 &&
    toolStates.every(
      ({ isPending, response }) => !isPending && response && !hasAppView(response.toolResult)
    )
  );
}

interface Step {
  did: string;
  failed: boolean;
}

function stepsOf(
  message: Message,
  { toolStates }: MessageRowContext,
  covered: readonly string[]
): Step[] {
  return getToolRequests(message).flatMap(({ id, toolCall }, index) => {
    if (covered.includes(id)) return [];
    const { value } = toolCall as {
      value?: { name?: string; arguments?: Record<string, unknown> };
    };
    const did = value?.name ? toolLine(value.name, value.arguments).did : 'Used a tool';
    return { did, failed: hasFailed(toolStates[index]?.response) };
  });
}

const FOLD_FROM = 3;

function StepsInShort({ steps }: { steps: Step[] }) {
  const { did, failed } = steps.find((step) => !step.failed) ?? steps[0];
  const same = steps.every((step) => step.did === did);
  return (
    <>
      <Icon name={failed ? 'x' : 'check'} className="b-s" />
      <span>
        {did} <small>{same ? `${steps.length} times` : `and ${steps.length - 1} more`}</small>
      </span>
    </>
  );
}

/** Many tool calls in a row become one line once the agent has moved on. */
function foldWork(rows: Row[]): React.ReactNode[] {
  const folded: React.ReactNode[] = [];
  for (let start = 0; start < rows.length;) {
    let end = start;
    while (end < rows.length && rows[end].work !== null) end++;
    const steps = rows.slice(start, end).flatMap(({ work }) => work ?? []);
    if (steps.length >= FOLD_FROM && end < rows.length) {
      folded.push(
        <details key={`work-${rows[start].key}`} className="b-row b-worked">
          <summary>
            <StepsInShort steps={steps} />
            <Icon name="right" className="b-s" />
          </summary>
          {rows.slice(start, end).map((row) => row.node)}
        </details>
      );
    } else folded.push(...rows.slice(start, end).map((row) => row.node));
    if (end < rows.length) folded.push(rows[end].node);
    start = end + 1;
  }
  return folded;
}

interface Row {
  key: string;
  node: React.ReactNode;
  /** What the tools in it did, for rows that only show tools. */
  work: Step[] | null;
}

interface MessageListProps {
  messages: Message[];
  /** Who answers in this job. Empty means Brandy. */
  agent?: string;
  sessionId: string;
  toolCallNotifications?: Map<string, NotificationEvent[]>;
  append?: (value: string) => void;
  isUserMessage: (message: Message) => boolean;
  isStreamingMessage?: boolean;
  /** When the first thing the user has not seen yet began. */
  newSince?: number;
  onMessageUpdate?: (
    messageId: string,
    newContent: string,
    editType: 'fork' | 'edit',
    retainedImages: ImageData[]
  ) => void;
  onRenderingComplete?: () => void;
  submitElicitationResponse?: (
    elicitationId: string,
    userData: Record<string, unknown> | null
  ) => Promise<boolean>;
}

export default function MessageList({
  messages,
  agent = '',
  sessionId,
  toolCallNotifications = emptyToolCallNotifications,
  append = emptyAppend,
  isUserMessage,
  isStreamingMessage = false,
  newSince,
  onMessageUpdate,
  onRenderingComplete,
  submitElicitationResponse,
}: MessageListProps) {
  const intl = useIntl();
  const stopped = useThreadNotes()[sessionId]?.stopped;
  const [showAllMessages, setShowAllMessages] = useState(false);
  const visibleMessages = useMemo(
    () =>
      messages.flatMap((message, index) =>
        message.metadata.userVisible && !isSumUpTalk(message) ? [{ message, index }] : []
      ),
    [messages]
  );
  const hiddenMessageCount = showAllMessages
    ? 0
    : Math.max(0, visibleMessages.length - MESSAGE_DISPLAY_LIMIT);
  const hasHiddenMessages = hiddenMessageCount > 0;
  const [onlyLatest, setOnlyLatest] = useState(true);
  const opened = visibleMessages.length > 0;
  useEffect(() => {
    if (!opened) return undefined;
    const timer = setTimeout(() => startTransition(() => setOnlyLatest(false)));
    return () => clearTimeout(timer);
  }, [opened]);

  const displayedMessages = useMemo(() => {
    if (onlyLatest) return visibleMessages.slice(-FIRST_MESSAGE_COUNT);
    if (!hasHiddenMessages) {
      return visibleMessages;
    }

    const tailStart = visibleMessages.length - TAIL_MESSAGE_COUNT;
    return [...visibleMessages.slice(0, HEAD_MESSAGE_COUNT), ...visibleMessages.slice(tailStart)];
  }, [onlyLatest, hasHiddenMessages, visibleMessages]);

  useEffect(() => {
    onRenderingComplete?.();
  }, [messages.length, onRenderingComplete, sessionId]);

  useEffect(() => {
    if (!hasHiddenMessages) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const isMac = window.electron.platform === 'darwin';
      const isSearchShortcut =
        (isMac ? event.metaKey : event.ctrlKey) && !event.shiftKey && event.key === 'f';

      if (isSearchShortcut) {
        setShowAllMessages(true);
      }
    };
    const handleFindCommand = () => setShowAllMessages(true);

    window.addEventListener('keydown', handleKeyDown);
    const unsubscribeFind = window.electron.on('find-command', handleFindCommand);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      unsubscribeFind();
    };
  }, [hasHiddenMessages]);

  const rowContexts = useMemo(() => deriveMessageRowContexts(messages), [messages]);
  const cards = useMemo(() => chatCards(messages), [messages]);
  const modelLabel = (model: InferenceModel) =>
    model.confirmed
      ? getModelDisplayName(model.id)
      : intl.formatMessage(i18n.requestedModel, { model: getModelDisplayName(model.id) });
  const rows: Row[] = [];
  let voice = agent;
  let announced = false;
  let turn: TurnCards | undefined;
  /** Below the tools that were used, above the answer. */
  let checklistAt = 0;
  let lastAt: number | null = null;
  let markNew = newSince !== undefined;
  const lastAsked = messages.findLastIndex(
    (message) => startsTurn(message) && !message.metadata.steer
  );

  const line = (key: string, className: string, text: string) => {
    rows.push({
      key,
      work: null,
      node: (
        <p key={key} className={className}>
          <span>{text}</span>
        </p>
      ),
    });
    checklistAt = rows.length;
  };

  const endTurn = () => {
    if (!turn) return;
    const { checklist } = turn;
    const last = turn === cards.turns.at(-1);
    const live = isStreamingMessage && last;
    const key = `turn-${cards.turns.indexOf(turn)}`;
    if (checklist) {
      rows.splice(checklistAt, 0, {
        key: `${key}-steps`,
        work: null,
        node: (
          <div key={`${key}-steps`} className="b-row">
            <ChecklistCard
              checklist={checklist}
              live={live}
              finished={turn.answered && !live && !(last && stopped)}
            />
          </div>
        ),
      });
    }
    if (hasCards(turn)) {
      rows.push({
        key,
        work: null,
        node: (
          <TurnEnd
            key={key}
            cards={turn}
            sessionId={sessionId}
            busy={live}
            append={last ? append : undefined}
          />
        ),
      });
    }
  };

  displayedMessages.forEach(({ message, index }, displayedIndex) => {
    if (cards.turns[index] !== turn) {
      endTurn();
      turn = cards.turns[index];
      checklistAt = rows.length;
    }
    if (!onlyLatest && hasHiddenMessages && displayedIndex === HEAD_MESSAGE_COUNT) {
      rows.push({
        key: 'hidden-messages',
        work: null,
        node: (
          <p key="hidden-messages" className="b-row b-earlier">
            {intl.formatMessage(i18n.hiddenMessages, { count: hiddenMessageCount })}{' '}
            <button type="button" className="b-link" onClick={() => setShowAllMessages(true)}>
              {intl.formatMessage(i18n.showAllMessages)}
            </button>
          </p>
        ),
      });
    }

    if (onlyToolResponses(message) || engineGaveUp(message)) return;

    const isUser = isUserMessage(message);
    const at = message.created * 1000;
    if (!sameDay(lastAt ?? Date.now(), at)) line(`day-${at}`, 'b-dayline', dayLine(at));
    lastAt = at;
    // The engine only knows full seconds.
    if (markNew && at > newSince! - 1000 && (!isUser || parseUpdate(textOf(message)))) {
      markNew = false;
      line('new', 'b-dayline b-newline', 'New');
    }
    const messageIdentifier = `${message.id ?? `msg-${index}`}-${message.created}`;
    const messageKey = getSystemNotification(message)
      ? `notification-${messageIdentifier}`
      : messageIdentifier;
    const trouble = troubleOf(message);
    if (trouble) {
      if (wasOvercome(messages, index, isStreamingMessage)) return;
      const node = <TroubleNote key={messageKey} trouble={trouble} sessionId={sessionId} />;
      rows.push({ key: messageKey, node, work: null });
      return;
    }
    const calls = getToolRequests(message).map(({ id }) => id);
    const covered = calls.filter((id) => cards.covered.has(id));
    const rowContext = rowContexts[index];
    const currentModel = inferenceModel(message);
    const previousModel = rowContext.previousModel;
    const modelChangeMessage =
      currentModel && previousModel && isModelChange(previousModel, currentModel)
        ? intl.formatMessage(i18n.modelChanged, {
            previousModel: modelLabel(previousModel),
            currentModel: modelLabel(currentModel),
          })
        : null;
    const toolNotifications = rowContext.toolStates.map((toolState) =>
      toolCallNotifications.get(toolState.requestId)
    );

    if (isUser) {
      const step = parseStepMessage(textOf(message));
      if (step) voice = step.agent === agentLabel('') ? '' : step.agent;
      // The step itself already shows who takes it.
      announced = !!step;
    } else if (!announced && !getSystemNotification(message)) {
      announced = true;
      rows.push({
        key: `voice-${messageKey}`,
        work: null,
        node: (
          <p key={`voice-${messageKey}`} className="b-speaker">
            <Face agent={voice} className="b-sm" />
            <b>{agentLabel(voice)}</b>
          </p>
        ),
      });
    }

    if (calls.length > 0 && covered.length === calls.length && !textOf(message)) {
      checklistAt = rows.length;
      return;
    }

    const node = (
      <MessageRow
        key={messageKey}
        append={append}
        isStreaming={
          isStreamingMessage &&
          !isUser &&
          index === messages.length - 1 &&
          message.role === 'assistant'
        }
        inWork={isStreamingMessage && index > lastAsked}
        isUser={isUser}
        message={message}
        modelChangeMessage={modelChangeMessage}
        onMessageUpdate={onMessageUpdate}
        rowContext={rowContext}
        sessionId={sessionId}
        submitElicitationResponse={submitElicitationResponse}
        toolNotifications={toolNotifications}
        covered={covered}
      />
    );
    const work = isQuietWork(message, rowContext) ? stepsOf(message, rowContext, covered) : null;
    rows.push({ key: messageKey, node, work });
    if (isUser || calls.length > 0) checklistAt = rows.length;
  });
  endTurn();

  return <>{foldWork(rows)}</>;
}
