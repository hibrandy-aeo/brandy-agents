import { memo, useCallback, useEffect, useRef, useState } from 'react';
import ImagePreview from './ImagePreview';
import MarkdownContent from './MarkdownContent';
import {
  getTextAndImageContent,
  imageDataFromMessage,
  type ImageData,
  type Message,
} from '../types/message';
import { getTextDirection } from '../utils/textDirection';
import { defineMessages, useIntl } from '../i18n';
import { Btn, Icon, IconBtn } from './brandy/ui';
import { isFolder, splitFiles } from './brandy/job/attachments';
import { MessageBar } from './brandy/job/MessageBar';
import { folderName } from './brandy/job/text';
import { FromTeam, ThreadsDone } from './brandy/cards/Handed';
import { NUDGE } from './brandy/job/unanswered';
import { GO_ON } from './brandy/threads/leftOver';
import { parseFromLead, parseFromThread } from './brandy/threads/role';
import { parseUpdate } from './brandy/threads/update';
import { parseStepMessage, parseWholeRun } from './brandy/workflows/compile';
import { WholeRunCard, WorkflowStepCard } from './brandy/workflows/WorkflowStepCard';

const i18n = defineMessages({
  editPlaceholder: {
    id: 'userMessage.editPlaceholder',
    defaultMessage: 'Write your message',
  },
  editAriaLabel: {
    id: 'userMessage.editAriaLabel',
    defaultMessage: 'Edit message content',
  },
  emptyError: {
    id: 'userMessage.emptyError',
    defaultMessage: 'Write something first.',
  },
  editInPlaceDescription: {
    id: 'userMessage.editInPlaceDescription',
    defaultMessage:
      'Sending it here replaces everything below it. A copy keeps this chat as it is.',
  },
  cancel: {
    id: 'userMessage.cancel',
    defaultMessage: 'Cancel',
  },
  cancelAriaLabel: {
    id: 'userMessage.cancelAriaLabel',
    defaultMessage: 'Cancel editing',
  },
  editInPlace: {
    id: 'userMessage.editInPlace',
    defaultMessage: 'Send here again',
  },
  editInPlaceAriaLabel: {
    id: 'userMessage.editInPlaceAriaLabel',
    defaultMessage: 'Send here again and replace what follows',
  },
  editInPlaceTitle: {
    id: 'userMessage.editInPlaceTitle',
    defaultMessage: 'Replaces everything below this message',
  },
  forkSession: {
    id: 'userMessage.forkSession',
    defaultMessage: 'Send in a copy',
  },
  forkSessionAriaLabel: {
    id: 'userMessage.forkSessionAriaLabel',
    defaultMessage: 'Send the changed message in a copy of this chat',
  },
  forkSessionTitle: {
    id: 'userMessage.forkSessionTitle',
    defaultMessage: 'Keeps this chat as it is',
  },
  editMessageAriaLabel: {
    id: 'userMessage.editMessageAriaLabel',
    defaultMessage: 'Edit message: {preview}',
  },
  removeImageFromEdit: {
    id: 'userMessage.removeImageFromEdit',
    defaultMessage: 'Remove image from message',
  },
  editImagesHeading: {
    id: 'userMessage.editImagesHeading',
    defaultMessage: 'Attached images',
  },
});

interface UserMessageProps {
  message: Message;
  onMessageUpdate?: (
    messageId: string,
    newContent: string,
    editType: 'fork' | 'edit',
    retainedImages: ImageData[]
  ) => void;
}

function UserMessage({ message, onMessageUpdate }: UserMessageProps) {
  const intl = useIntl();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { textContent, imagePaths } = getTextAndImageContent(message);
  const { text: spokenText, paths } = splitFiles(textContent);
  const messageDir = getTextDirection(spokenText) ?? undefined;
  const editDir = getTextDirection(editContent) ?? undefined;

  const messageImages: ImageData[] = imageDataFromMessage(message);

  const [removedImageIndices, setRemovedImageIndices] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!isEditing) {
      setEditContent(textContent);
    }
  }, [message.content, textContent, message.id, isEditing]);

  const initializeEditMode = useCallback(() => {
    setEditContent(textContent);
    setError(null);
    setRemovedImageIndices(new Set());
  }, [textContent]);

  const handleRemoveImage = useCallback((index: number) => {
    setRemovedImageIndices((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  }, []);

  const handleEditClick = useCallback(() => {
    const newEditingState = !isEditing;
    setIsEditing(newEditingState);

    if (newEditingState) {
      initializeEditMode();

      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(
            textareaRef.current.value.length,
            textareaRef.current.value.length
          );
        }
      }, 50);
    }
  }, [isEditing, initializeEditMode]);

  const handleContentChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value;
    setEditContent(newContent);
    setError(null);
  }, []);

  const handleSave = useCallback(
    (editType: 'fork' | 'edit') => {
      const retainedImages = messageImages.filter((_, index) => !removedImageIndices.has(index));

      if (editContent.trim().length === 0 && retainedImages.length === 0) {
        setError(intl.formatMessage(i18n.emptyError));
        return;
      }

      setIsEditing(false);

      if (
        editType === 'edit' &&
        editContent.trim() === textContent.trim() &&
        retainedImages.length === messageImages.length
      ) {
        return;
      }

      if (onMessageUpdate && message.id) {
        onMessageUpdate(message.id, editContent, editType, retainedImages);
      }
    },
    [
      editContent,
      textContent,
      onMessageUpdate,
      message.id,
      intl,
      messageImages,
      removedImageIndices,
    ]
  );

  const handleCancel = useCallback(() => {
    setIsEditing(false);
    setEditContent(textContent);
    setError(null);
  }, [textContent]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSave('fork');
      }
    },
    [handleCancel, handleSave]
  );

  useEffect(() => {
    if (textareaRef.current && isEditing) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [editContent, isEditing]);

  const workflowStep = isEditing ? null : parseStepMessage(textContent);
  if (workflowStep) {
    return <WorkflowStepCard step={workflowStep} />;
  }
  const wholeRun = isEditing ? null : parseWholeRun(textContent);
  if (wholeRun) {
    return <WholeRunCard run={wholeRun} />;
  }

  const update = parseUpdate(textContent);
  if (update) return <ThreadsDone news={update} />;
  const handed = parseFromLead(textContent);
  if (!isEditing && (handed ?? textContent).trim() === GO_ON) {
    return <p className="b-nudge">The app was closed, so it was asked to go on.</p>;
  }
  if (handed !== null) return <FromTeam text={handed} />;
  const other = parseFromThread(textContent);
  if (other) return <FromTeam text={other.text} thread={other.title} />;

  if (!isEditing && textContent.trim() === NUDGE) {
    return <p className="b-nudge">It stopped before it answered, so it was asked to go on.</p>;
  }

  if (isEditing) {
    return (
      <div className="b-editmsg">
        <textarea
          ref={textareaRef}
          dir={editDir}
          value={editContent}
          onChange={handleContentChange}
          onKeyDown={handleKeyDown}
          placeholder={intl.formatMessage(i18n.editPlaceholder)}
          aria-label={intl.formatMessage(i18n.editAriaLabel)}
          aria-describedby={error ? `error-${message.id}` : undefined}
        />
        {messageImages.length > 0 && (
          <div>
            <p className="b-dim">{intl.formatMessage(i18n.editImagesHeading)}</p>
            <div className="b-pics">
              {messageImages.map((img, index) => {
                if (removedImageIndices.has(index)) return null;
                return (
                  <div key={index}>
                    <ImagePreview src={`data:${img.mimeType};base64,${img.data}`} />
                    <IconBtn
                      icon="x"
                      label={intl.formatMessage(i18n.removeImageFromEdit)}
                      onClick={() => handleRemoveImage(index)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {error && (
          <p id={`error-${message.id}`} className="b-problem" role="alert">
            {error}
          </p>
        )}
        <p className="b-dim">{intl.formatMessage(i18n.editInPlaceDescription)}</p>
        <div className="b-act">
          <Btn
            look="primary"
            onClick={() => handleSave('edit')}
            aria-label={intl.formatMessage(i18n.editInPlaceAriaLabel)}
            title={intl.formatMessage(i18n.editInPlaceTitle)}
          >
            {intl.formatMessage(i18n.editInPlace)}
          </Btn>
          <Btn
            onClick={() => handleSave('fork')}
            aria-label={intl.formatMessage(i18n.forkSessionAriaLabel)}
            title={intl.formatMessage(i18n.forkSessionTitle)}
          >
            {intl.formatMessage(i18n.forkSession)}
          </Btn>
          <Btn onClick={handleCancel} aria-label={intl.formatMessage(i18n.cancelAriaLabel)}>
            {intl.formatMessage(i18n.cancel)}
          </Btn>
        </div>
      </div>
    );
  }

  return (
    <div className="b-me">
      {spokenText.trim() && (
        <div className="b-bubble user-message-bubble" dir={messageDir}>
          <div ref={contentRef}>
            <MarkdownContent content={spokenText} className="user-message" />
          </div>
        </div>
      )}
      {paths.length > 0 && (
        <ul className="b-gone-along" aria-label="Files">
          {paths.map((path) => (
            <li key={path} title={path}>
              <Icon name={isFolder(path) ? 'folder' : 'file'} className="b-s" />
              <span>{folderName(path)}</span>
            </li>
          ))}
        </ul>
      )}
      {imagePaths.length > 0 && (
        <div className="b-pics">
          {imagePaths.map((imagePath, index) => (
            <ImagePreview key={index} src={imagePath} />
          ))}
        </div>
      )}
      <MessageBar
        message={message}
        text={textContent}
        contentRef={contentRef}
        edit={
          onMessageUpdate && {
            label: intl.formatMessage(i18n.editMessageAriaLabel, {
              preview: `${textContent.substring(0, 50)}${textContent.length > 50 ? '...' : ''}`,
            }),
            start: handleEditClick,
          }
        }
      />
    </div>
  );
}

export default memo(UserMessage);
