import { memo, useMemo, useRef } from 'react';
import ImagePreview from './ImagePreview';
import MarkdownContent from './MarkdownContent';
import ThinkingContent from './ThinkingContent';
import ToolCallWithResponse from './ToolCallWithResponse';
import FinalOutputLine, { isFinalOutputToolRequest } from './FinalOutputLine';
import {
  getTextAndImageContent,
  getThinkingContent,
  getToolRequests,
  getAnyToolConfirmationData,
  getToolConfirmationContent,
  getElicitationContent,
  type Message,
  type NotificationEvent,
  type OutputTokenLimitKind,
} from '../types/message';
import ToolCallConfirmation from './ToolCallConfirmation';
import ElicitationRequest from './ElicitationRequest';
import { getTextDirection } from '../utils/textDirection';
import { useOpenBeside, useResult } from './brandy/job/results';
import { isLong } from './brandy/job/documents';
import { MessageBar } from './brandy/job/MessageBar';
import { Icon } from './brandy/ui';
import type { ToolRenderState } from './messageRowContext';
import {
  STREAMING_RENDER_COOLDOWN_MS,
  useThrottledStreamingText,
} from '../hooks/useThrottledStreamingText';

const OUTPUT_TOKEN_LIMIT_NOTICES: Record<OutputTokenLimitKind, string> = {
  partial: 'The model ran out of room, so this answer may stop early. Ask it to go on.',
  empty: 'The model ran out of room before it could answer. Ask again with a shorter request.',
  reasoning:
    'The model used all its room for thinking. Send your message again, or write /compact first to free up room.',
};

const MAX_STREAMING_MARKDOWN_LENGTH = 16_000;
const LARGE_STREAMING_RENDER_COOLDOWN_MS = 250;

interface GooseMessageProps {
  sessionId: string;
  message: Message;
  toolStates: readonly ToolRenderState[];
  /** The tool calls that a card under the answer stands for. */
  covered: readonly string[];
  toolNotifications: readonly (NotificationEvent[] | undefined)[];
  toolConfirmationShownInline: boolean;
  append: (value: string) => void;
  isStreaming: boolean;
  /** The agent has not finished this turn yet, so a tool without an answer still runs. */
  inWork: boolean;
  submitElicitationResponse?: (
    elicitationId: string,
    userData: Record<string, unknown> | null
  ) => Promise<boolean>;
}

function GooseMessage({
  sessionId,
  message,
  toolStates,
  covered,
  toolNotifications,
  toolConfirmationShownInline,
  append,
  isStreaming,
  inWork,
  submitElicitationResponse,
}: GooseMessageProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);

  const outputTokenLimitReached = message.metadata.outputTokenLimitReached === true;
  const isOutputTokenLimitFallback =
    outputTokenLimitReached && message.metadata.fallbackContent === true;
  const { textContent, imagePaths: allImagePaths } = getTextAndImageContent(message);
  const displayText = isOutputTokenLimitFallback ? '' : textContent;
  const imagePaths = isOutputTokenLimitFallback ? [] : allImagePaths;
  const thinkingContent = isOutputTokenLimitFallback ? null : getThinkingContent(message);

  const toolRequests = getToolRequests(message);
  const shouldThrottleStreamingText =
    isStreaming && displayText.length > 0 && toolRequests.length === 0 && imagePaths.length === 0;
  const streamingRenderCooldownMs =
    displayText.length > MAX_STREAMING_MARKDOWN_LENGTH
      ? LARGE_STREAMING_RENDER_COOLDOWN_MS
      : STREAMING_RENDER_COOLDOWN_MS;
  const markdownText = useThrottledStreamingText(
    displayText,
    shouldThrottleStreamingText,
    streamingRenderCooldownMs
  );
  const messageDir = useMemo(() => getTextDirection(displayText) ?? undefined, [displayText]);
  const elicitationContent = getElicitationContent(message);
  const question = getToolConfirmationContent(message) && getAnyToolConfirmationData(message);
  const hasElicitation = elicitationContent !== undefined;
  const outputTokenLimitNotice =
    OUTPUT_TOKEN_LIMIT_NOTICES[
      message.metadata.outputTokenLimitKind ?? (isOutputTokenLimitFallback ? 'empty' : 'partial')
    ];
  const elicitationData =
    elicitationContent?.data.actionType === 'elicitation'
      ? (elicitationContent.data as typeof elicitationContent.data & {
          isSubmitted?: boolean;
          isCancelled?: boolean;
        })
      : undefined;

  const result = useResult(isStreaming ? undefined : message.id);
  const openBeside = useOpenBeside();
  const hasText = !!displayText.trim();
  const answered = !isStreaming && (hasText || imagePaths.length > 0) && toolRequests.length === 0;

  return (
    <div className="goose-message b-said">
      {thinkingContent && <ThinkingContent content={thinkingContent} />}

      {result ? (
        <div className="b-made">
          {result.document.say && <MarkdownContent content={result.document.say} />}
          <button type="button" className="b-file" onClick={result.open}>
            <Icon name="file" className="b-s" />
            {result.document.title}
          </button>
        </div>
      ) : (
        hasText && (
          <div ref={contentRef} className="agent-message-bubble" dir={messageDir}>
            <MarkdownContent content={markdownText} />
          </div>
        )
      )}

      {imagePaths.length > 0 && (
        <div className="b-pics">
          {imagePaths.map((imagePath, index) => (
            <ImagePreview key={index} src={imagePath} />
          ))}
        </div>
      )}

      {toolRequests.map((toolRequest, toolIndex) => {
        const toolState = toolStates[toolIndex];
        if (covered.includes(toolRequest.id) && !toolState.isPending) return null;
        return (
          <div className="goose-message-tool" key={toolRequest.id}>
            {isFinalOutputToolRequest(toolRequest) ? (
              <FinalOutputLine toolResponse={toolState.response} isStreaming={inWork} />
            ) : (
              <ToolCallWithResponse
                sessionId={sessionId}
                isCancelledMessage={false}
                toolRequest={toolRequest}
                toolResponse={toolState.response}
                notifications={toolNotifications[toolIndex]}
                isStreamingMessage={inWork}
                isPendingApproval={toolState.isPending}
                append={append}
                confirmationContent={toolState.confirmation}
              />
            )}
          </div>
        );
      })}

      {answered && (
        <MessageBar
          message={message}
          text={result ? '' : displayText}
          contentRef={contentRef}
          answer={displayText}
          more={
            !result && openBeside && message.id && isLong(displayText)
              ? [
                  {
                    icon: 'file',
                    label: 'Open as a document',
                    onSelect: () => openBeside(message.id!),
                  },
                ]
              : []
          }
        />
      )}

      {outputTokenLimitReached && <p className="b-dim">{outputTokenLimitNotice}</p>}

      {question && !toolConfirmationShownInline && <ToolCallConfirmation question={question} />}

      {hasElicitation && submitElicitationResponse && (
        <ElicitationRequest
          isCancelledMessage={elicitationData?.isCancelled === true}
          isClicked={elicitationData?.isSubmitted === true}
          actionRequiredContent={elicitationContent}
          onSubmit={submitElicitationResponse}
        />
      )}
    </div>
  );
}

export default memo(GooseMessage);
