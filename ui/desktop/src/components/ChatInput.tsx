import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { PermissionSwitch } from './brandy/PermissionSwitch';
import { Icon, IconBtn } from './brandy/ui';
import { wake } from '../acp/rest';
import { ChatState } from '../types/chatState';
import { LocalMessageStorage } from '../utils/localMessageStorage';
import { cn } from '../utils';
import { useModelAndProvider } from './ModelAndProviderContext';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { useFocusOnTyping } from '../hooks/useFocusOnTyping';
import { toastError } from '../toasts';
import MentionPopover, { DisplayItemWithMatch } from './MentionPopover';
import { DroppedFile, useFileDrop } from '../hooks/useFileDrop';
import { Recipe } from '../recipe';
import { FolderSheet } from './brandy/job/FolderSheet';
import { ModelMenu } from './brandy/job/ModelMenu';
import { PlanHint } from './brandy/job/PlanHint';
import { Quoted, withQuote } from './brandy/job/Quoted';
import { RoomRing } from './brandy/job/RoomRing';
import { ToolsSheet } from './brandy/job/ToolsSheet';
import { useJobTools } from './brandy/job/useJobTools';
import type { MenuItem } from './brandy/menu';
import { BuddyModel } from './brandy/assistant/BuddyModel';
import type { ChatPlace } from './brandy/space/place';
import { MessageQueue, QueuedMessage } from './MessageQueue';
import { detectInterruption } from '../utils/interruptionDetector';
import { AddMenu } from './brandy/job/AddMenu';
import { asFolder, isFolder, typedFiles, withFiles } from './brandy/job/attachments';
import { folderName } from './brandy/job/text';
import { Added } from './brandy/job/Added';
import { VoiceSheet } from './brandy/job/VoiceSheet';
import type { Message } from '../types/message';
import { getInitialWorkingDir } from '../utils/workingDir';
import { trackFileAttached, trackVoiceDictation } from '../utils/analytics';
import { getNavigationShortcutText } from '../utils/keyboardShortcuts';
import { UserInput, ImageData } from '../types/message';
import { compressImageDataUrl } from '../utils/conversionUtils';
import { getTextDirection } from '../utils/textDirection';
import { useSuggestedText } from './brandy/space/ask';
import { defineMessages, useIntl } from '../i18n';
import TurndownService from 'turndown';
import type { NextChatExtensionDraft } from '../utils/nextChatExtensions';
import { LiveVoiceButton } from './LiveVoiceButton';
import type { LiveVoiceAvailabilityResponse_unstable } from '@aaif/goose-acp-client';
import { isLiveVoiceActive, type LiveVoiceController } from '../liveVoice/useLiveVoice';

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
});

turndown.addRule('complexLinks', {
  filter: (node) => {
    return (
      node.nodeName === 'A' && !!node.getAttribute('href') && /\n/.test(node.textContent || '')
    );
  },
  replacement: (content, node) => {
    const el = node as HTMLElement;
    const href = el.getAttribute('href')!;
    const label = content.replace(/\n+/g, ' ').trim();
    return `[${label}](${href})`;
  },
});

interface PastedImage {
  id: string;
  dataUrl: string;
  isLoading: boolean;
  error?: string;
}

type ChatInputLiveVoice = Pick<LiveVoiceController, 'phase' | 'muted' | 'stop' | 'toggleMute'> & {
  availability: LiveVoiceAvailabilityResponse_unstable | null;
  activeInAnotherSession: boolean;
  start: () => Promise<void>;
};

const moveQueuedMessageToFront = (
  messages: QueuedMessage[],
  messageId: string
): QueuedMessage[] => {
  const selectedMessage = messages.find((msg) => msg.id === messageId);
  if (!selectedMessage) return messages;
  return [selectedMessage, ...messages.filter((msg) => msg.id !== messageId)];
};

const removeQueuedMessage = (messages: QueuedMessage[], messageId: string): QueuedMessage[] =>
  messages.filter((msg) => msg.id !== messageId);

const MAX_IMAGES_PER_MESSAGE = 10;
/** Small text on a screen has to stay readable. */
const SCREENSHOT_SIDE = 1568;

// Manual compact trigger message - must match backend constant
const MANUAL_COMPACT_TRIGGER = '/compact';

const i18n = defineMessages({
  dictationError: {
    id: 'chatInput.dictationError',
    defaultMessage: 'Could not write down your voice',
  },
  waitingForImages: {
    id: 'chatInput.waitingForImages',
    defaultMessage: 'Waiting for images to save...',
  },
  processingDroppedFiles: {
    id: 'chatInput.processingDroppedFiles',
    defaultMessage: 'Processing dropped files...',
  },
  recording: {
    id: 'chatInput.recording',
    defaultMessage: 'Recording...',
  },
  transcribing: {
    id: 'chatInput.transcribing',
    defaultMessage: 'Transcribing...',
  },
  restartingSession: {
    id: 'chatInput.restartingSession',
    defaultMessage: 'Restarting session...',
  },
  typeMessage: {
    id: 'chatInput.typeMessage',
    defaultMessage: 'Type a message to send',
  },
  send: {
    id: 'chatInput.send',
    defaultMessage: 'Send',
  },
  waitingForCancellation: {
    id: 'chatInput.waitingForCancellation',
    defaultMessage: 'Waiting for cancellation to finish',
  },
  failedToReadImage: {
    id: 'chatInput.failedToReadImage',
    defaultMessage: 'Could not read this picture',
  },
});

interface ChatInputProps {
  sessionId: string | null;
  place?: ChatPlace;
  /** Two message boxes can be on screen. This one gets what the user types. */
  front?: boolean;
  handleSubmit: (input: UserInput) => void;
  chatState: ChatState;
  hasActiveRun: boolean;
  onStop?: () => void;
  onSteerQueuedMessage?: (input: UserInput) => Promise<boolean>;
  pauseQueueOnStop?: boolean;
  queueProcessingBlocked?: boolean;
  commandHistory?: string[];
  initialValue?: string;
  /**
   * Unsent input, held above the route outlet so it outlives the unmount.
   * Only New Chat passes it: every other chat stays mounted in
   * `ChatSessionsContainer` and keeps its text in local state.
   */
  draftRef?: React.RefObject<string>;
  droppedFiles?: DroppedFile[];
  onFilesProcessed?: () => void;
  totalTokens?: number;
  contextLimit?: number;
  accumulatedCost?: number | null;
  messages?: Message[];
  disableAnimation?: boolean;
  recipe?: Recipe | null;
  recipeId?: string | null;
  initialPrompt?: string;
  append?: (message: Message) => void;
  onWorkingDirChange: (newDir: string) => Promise<void> | void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  sessionModel?: string | null;
  sessionProvider?: string | null;
  workingDir?: string | null;
  nextChatExtensionDraft?: NextChatExtensionDraft;
  onNextChatExtensionDraftChange?: (draft: NextChatExtensionDraft) => void;
  liveVoice?: ChatInputLiveVoice;
  /** What the next message is about. */
  quote?: string | null;
  onQuoteDone?: () => void;
  /** Shown first in the row under the text, such as the choice of agent. */
  leading?: React.ReactNode;
  /** Where the work goes, at the start of the line under the box. */
  where?: React.ReactNode;
  placeholder?: string;
  /** In place of the model menu, before the first message to an agent with a model of its own. */
  modelOfAgent?: React.ReactNode;
}

export default function ChatInput({
  sessionId,
  place = 'thread',
  front = true,
  handleSubmit,
  chatState = ChatState.Idle,
  hasActiveRun,
  onStop,
  onSteerQueuedMessage,
  pauseQueueOnStop = false,
  queueProcessingBlocked = false,
  commandHistory = [],
  initialValue = '',
  draftRef,
  droppedFiles = [],
  onFilesProcessed,
  totalTokens,
  contextLimit,
  accumulatedCost,
  messages = [],
  disableAnimation = false,
  recipe: _recipe,
  recipeId: _recipeId,
  initialPrompt,
  append: _append,
  onWorkingDirChange,
  inputRef,
  sessionModel,
  sessionProvider,
  workingDir,
  nextChatExtensionDraft,
  onNextChatExtensionDraftChange,
  liveVoice,
  quote = null,
  onQuoteDone,
  leading,
  where,
  placeholder,
  modelOfAgent,
}: ChatInputProps) {
  const [_value, setValue] = useState(initialValue);
  const [displayValue, setDisplayValue] = useState(initialValue); // For immediate visual feedback
  const [pastedImages, setPastedImages] = useState<PastedImage[]>([]);

  // Every path that puts text in the input goes through here, so the draft cannot
  // miss one: typing, dictation, link paste, history, file and mention insertion.
  const applyInputValue = useCallback(
    (next: string) => {
      setDisplayValue(next);
      setValue(next);
      if (draftRef) {
        draftRef.current = next;
      }
    },
    [draftRef]
  );

  // Derived state - chatState != Idle means we're in some form of loading state
  const isLoading = chatState !== ChatState.Idle;
  const liveVoiceBlocksSubmission = liveVoice ? isLiveVoiceActive(liveVoice.phase) : false;
  const isSubmissionBusy = isLoading || hasActiveRun || liveVoiceBlocksSubmission;
  const isSubmissionBusyRef = useRef(isSubmissionBusy);
  const composerDir = useMemo(() => getTextDirection(displayValue) ?? undefined, [displayValue]);
  const queueProcessingBlockedRef = useRef(queueProcessingBlocked);
  const wasSubmissionBusyRef = useRef(isSubmissionBusy);
  const wasQueueProcessingBlockedRef = useRef(queueProcessingBlocked);
  isSubmissionBusyRef.current = isSubmissionBusy;
  queueProcessingBlockedRef.current = queueProcessingBlocked;

  // Queue functionality - ephemeral, only exists in memory for this chat instance
  const [queuedMessages, setQueuedMessages] = useState<QueuedMessage[]>([]);
  const queuePausedRef = useRef(false);
  const editingMessageIdRef = useRef<string | null>(null);
  const sendAfterStopMessageIdRef = useRef<string | null>(null);
  const sendNowInFlightMessageIdsRef = useRef<Set<string>>(new Set());
  const [sendNowInFlightMessageIds, setSendNowInFlightMessageIds] = useState<ReadonlySet<string>>(
    new Set()
  );
  const [lastInterruption, setLastInterruption] = useState<string | null>(null);

  const setSendNowInFlightMessage = useCallback((messageId: string, isInFlight: boolean) => {
    const nextMessageIds = new Set(sendNowInFlightMessageIdsRef.current);
    if (isInFlight) {
      nextMessageIds.add(messageId);
    } else {
      nextMessageIds.delete(messageId);
    }
    sendNowInFlightMessageIdsRef.current = nextMessageIds;
    setSendNowInFlightMessageIds(nextMessageIds);
  }, []);

  const pauseRemainingQueue = useCallback(() => {
    queuePausedRef.current = true;
  }, []);

  const clearPendingSendAfterStop = useCallback((messageId?: string) => {
    if (!messageId || sendAfterStopMessageIdRef.current === messageId) {
      sendAfterStopMessageIdRef.current = null;
    }
  }, []);

  const clearQueueState = useCallback(() => {
    queuePausedRef.current = false;
    sendAfterStopMessageIdRef.current = null;
    setLastInterruption(null);
  }, []);

  const intl = useIntl();
  const { currentModel: configModel, currentProvider: configProvider } = useModelAndProvider();

  // Local override for when the user changes the model in the modal,
  // before the session object is re-fetched from the backend.
  const [modelOverride, setModelOverride] = useState<{ model: string; provider: string } | null>(
    null
  );
  const [sheet, setSheet] = useState<'folder' | 'tools' | null>(null);
  const [settingUpVoice, setSettingUpVoice] = useState(false);
  const effectiveModel = modelOverride?.model ?? sessionModel ?? configModel;
  const effectiveProvider = modelOverride?.provider ?? sessionProvider ?? configProvider;

  // Clear override when the underlying data catches up (session props for
  // active chats, config defaults for Hub / no-session contexts).
  useEffect(() => {
    if (!modelOverride) return;
    const sessionCaughtUp =
      sessionModel === modelOverride.model && sessionProvider === modelOverride.provider;
    const configCaughtUp =
      !sessionId &&
      configModel === modelOverride.model &&
      configProvider === modelOverride.provider;
    if (sessionCaughtUp || configCaughtUp) {
      setModelOverride(null);
    }
  }, [sessionModel, sessionProvider, configModel, configProvider, sessionId, modelOverride]);
  const [workingDirOverride, setWorkingDirOverride] = useState<string | null>(null);
  const currentWorkingDir = workingDirOverride ?? workingDir ?? getInitialWorkingDir();
  const jobTools = useJobTools(sessionId, nextChatExtensionDraft, onNextChatExtensionDraftChange);

  useEffect(() => {
    setWorkingDirOverride(null);
  }, [sessionId, workingDir]);

  // Save queue state (paused/interrupted) to storage
  useEffect(() => {
    try {
      window.sessionStorage.setItem('goose-queue-paused', JSON.stringify(queuePausedRef.current));
    } catch (error) {
      console.error('Error saving queue pause state:', error);
    }
  }, [queuedMessages]); // Save when queue changes

  useEffect(() => {
    try {
      window.sessionStorage.setItem('goose-queue-interruption', JSON.stringify(lastInterruption));
    } catch (error) {
      console.error('Error saving queue interruption state:', error);
    }
  }, [lastInterruption]);

  // Cleanup effect - save final state on component unmount
  useEffect(() => {
    return () => {
      // Save final queue state when component unmounts
      try {
        window.sessionStorage.setItem('goose-queue-paused', JSON.stringify(queuePausedRef.current));
        window.sessionStorage.setItem('goose-queue-interruption', JSON.stringify(lastInterruption));
      } catch (error) {
        console.error('Error saving queue state on unmount:', error);
      }
    };
  }, [lastInterruption]); // Include lastInterruption in dependency array

  // Queue processing
  useEffect(() => {
    const becameAvailable = wasSubmissionBusyRef.current && !isSubmissionBusy;
    const becameUnblocked = wasQueueProcessingBlockedRef.current && !queueProcessingBlocked;
    const hasSendNowInFlight = sendNowInFlightMessageIdsRef.current.size > 0;

    if (
      (becameAvailable || (becameUnblocked && !isSubmissionBusy)) &&
      !queueProcessingBlocked &&
      !hasSendNowInFlight &&
      queuedMessages.length > 0
    ) {
      const pendingSendAfterStopId = sendAfterStopMessageIdRef.current;
      const messageToSend = pendingSendAfterStopId
        ? queuedMessages.find((message) => message.id === pendingSendAfterStopId)
        : queuedMessages[0];

      if (pendingSendAfterStopId && !messageToSend) {
        clearPendingSendAfterStop(pendingSendAfterStopId);
        wasSubmissionBusyRef.current = isSubmissionBusy;
        wasQueueProcessingBlockedRef.current = queueProcessingBlocked;
        return;
      }

      // Saving or cancelling the edit sends it.
      const isBeingEdited =
        messageToSend !== undefined && messageToSend.id === editingMessageIdRef.current;
      if (!messageToSend || isBeingEdited) {
        wasSubmissionBusyRef.current = isSubmissionBusy;
        wasQueueProcessingBlockedRef.current = queueProcessingBlocked;
        return;
      }

      const shouldSendAfterStop = pendingSendAfterStopId === messageToSend.id;
      const shouldProcessQueue = !queuePausedRef.current || lastInterruption || shouldSendAfterStop;

      if (shouldProcessQueue) {
        LocalMessageStorage.addMessage(messageToSend.content);
        handleSubmit({ msg: messageToSend.content, images: messageToSend.images });
        if (shouldSendAfterStop) {
          clearPendingSendAfterStop(messageToSend.id);
        }
        setQueuedMessages((prev) => {
          const newQueue = shouldSendAfterStop
            ? removeQueuedMessage(prev, messageToSend.id)
            : prev.slice(1);
          // If queue becomes empty after processing, clear the paused state
          if (newQueue.length === 0) {
            clearQueueState();
          } else if (shouldSendAfterStop) {
            pauseRemainingQueue();
          }
          return newQueue;
        });

        // Clear the interruption flag after processing the interruption message
        if (lastInterruption) {
          setLastInterruption(null);
          // Keep the queue paused after sending the interruption message
          // User can manually resume if they want to continue with queued messages
          pauseRemainingQueue();
        }
      }
    }
    wasSubmissionBusyRef.current = isSubmissionBusy;
    wasQueueProcessingBlockedRef.current = queueProcessingBlocked;
  }, [
    isSubmissionBusy,
    queueProcessingBlocked,
    queuedMessages,
    handleSubmit,
    lastInterruption,
    clearPendingSendAfterStop,
    clearQueueState,
    pauseRemainingQueue,
  ]);
  const [mentionPopover, setMentionPopover] = useState<{
    isOpen: boolean;
    position: { x: number; y: number };
    query: string;
    mentionStart: number;
    selectedIndex: number;
    isSlashCommand: boolean;
  }>({
    isOpen: false,
    position: { x: 0, y: 0 },
    query: '',
    mentionStart: -1,
    selectedIndex: 0,
    isSlashCommand: false,
  });
  const mentionPopoverRef = useRef<{
    getDisplayFiles: () => DisplayItemWithMatch[];
    selectFile: (index: number) => void;
  }>(null);

  // Audio recorder hook for voice dictation
  const { isEnabled, isRecording, isTranscribing, startRecording, stopRecording } =
    useAudioRecorder({
      onTranscription: (text) => {
        trackVoiceDictation('transcribed');

        const transcript = text.trim();
        if (!transcript) return;

        const draft = displayValue.trim();
        if (/^submit\.?$/i.test(transcript)) {
          if (draft) {
            trackVoiceDictation('auto_submit');
            performSubmit(draft);
          }
          return;
        }

        applyInputValue(draft ? `${draft} ${transcript}` : transcript);
        textAreaRef.current?.focus();
      },
      onError: (message) => {
        const errorType = 'DictationError';
        trackVoiceDictation('error', undefined, errorType);
        toastError({
          title: intl.formatMessage(i18n.dictationError),
          msg: message,
        });
      },
    });
  const internalTextAreaRef = useRef<HTMLTextAreaElement>(null);
  const textAreaRef = inputRef || internalTextAreaRef;
  const timeoutRefsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    // The draft is restored here rather than through `initialValue`, because this
    // effect also runs on mount and would overwrite a value seeded into `useState`.
    // It stays a ref for the same reason: a prop that changed on every keystroke
    // would re-run this effect and reset the state it clears below.
    const restored = draftRef?.current || initialValue;
    setValue(restored);
    setDisplayValue(restored);
    setPastedImages([]);
    setHistoryIndex(-1);
    setIsInGlobalHistory(false);
    setHasUserTyped(false);
  }, [initialValue, draftRef]);

  useEffect(() => {
    if (initialPrompt && messages.length === 0) {
      setDisplayValue(initialPrompt);
      setValue(initialPrompt);
      setTimeout(() => {
        textAreaRef.current?.focus();
      }, 0);
    }
  }, [initialPrompt, messages.length, textAreaRef]);

  useEffect(() => {
    if (quote) textAreaRef.current?.focus();
  }, [quote, textAreaRef]);

  useSuggestedText(front, (text) => {
    if (!_value.includes(text.trim())) {
      applyInputValue(_value.trim() ? `${_value.trimEnd()}\n\n${text}` : text);
    }
    setTimeout(() => textAreaRef.current?.focus(), 0);
  });

  const [isComposing, setIsComposing] = useState(false);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [savedInput, setSavedInput] = useState('');
  const [isInGlobalHistory, setIsInGlobalHistory] = useState(false);
  const [hasUserTyped, setHasUserTyped] = useState(false);

  // Use shared file drop hook for ChatInput
  const {
    droppedFiles: localDroppedFiles,
    setDroppedFiles: setLocalDroppedFiles,
    handleDrop: handleLocalDrop,
    handleDragOver: handleLocalDragOver,
    addFiles,
  } = useFileDrop();

  // Merge local dropped files with parent dropped files
  const allDroppedFiles = useMemo(
    () => [...droppedFiles, ...localDroppedFiles],
    [droppedFiles, localDroppedFiles]
  );

  const handleRemoveDroppedFile = (idToRemove: string) => {
    // Remove from local dropped files
    setLocalDroppedFiles((prev) => prev.filter((file) => file.id !== idToRemove));

    // If it's from parent, call the parent's callback
    if (onFilesProcessed && droppedFiles.some((file) => file.id === idToRemove)) {
      onFilesProcessed();
    }
  };

  const handleRemovePastedImage = (idToRemove: string) => {
    setPastedImages((currentImages) => currentImages.filter((img) => img.id !== idToRemove));
  };

  useEffect(() => {
    if (front) textAreaRef.current?.focus();
  }, [front, textAreaRef]);

  useFocusOnTyping(textAreaRef, front && !isRecording);

  // Cleanup effect for component unmount - prevent memory leaks
  useEffect(() => {
    return () => {
      // Clear all tracked timeouts
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const timeouts = timeoutRefsRef.current;
      timeouts.forEach((timeoutId) => {
        window.clearTimeout(timeoutId);
      });
      timeouts.clear();
    };
  }, []);

  const handleChange = (evt: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = evt.target.value;
    const cursorPosition = evt.target.selectionStart;

    applyInputValue(val);
    setHasUserTyped(true);
    // So that it is awake by the time the message is sent, which tries again if this fails.
    if (sessionId) wake(sessionId).catch(() => {});
    checkForMentionOrSlash(val, cursorPosition, evt.target);
  };

  const checkForMentionOrSlash = (
    text: string,
    cursorPosition: number,
    textArea: HTMLTextAreaElement
  ) => {
    const isSlashCommand = text.startsWith('/');
    const beforeCursor = text.slice(0, cursorPosition);
    const lastAtIndex = isSlashCommand ? 0 : beforeCursor.lastIndexOf('@');

    if (lastAtIndex === -1) {
      // No @ found, close mention popover
      setMentionPopover((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    // Check if there's a space between @ and cursor (which would end the mention)
    const afterAt = beforeCursor.slice(lastAtIndex + 1);
    if (afterAt.includes(' ') || afterAt.includes('\n')) {
      setMentionPopover((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    // Calculate position for the popover - position it above the chat input
    const textAreaRect = textArea.getBoundingClientRect();

    setMentionPopover((prev) => ({
      ...prev,
      isOpen: true,
      position: {
        x: textAreaRect.left,
        y: textAreaRect.top, // Position at the top of the textarea
      },
      query: afterAt,
      mentionStart: lastAtIndex,
      selectedIndex: 0, // Reset selection when query changes
      isSlashCommand,
      // filteredFiles will be populated by the MentionPopover component
    }));
  };

  const convertImagesToImageData = useCallback((): ImageData[] => {
    const pastedImageData: ImageData[] = pastedImages
      .filter((img) => img.dataUrl && !img.error && !img.isLoading)
      .map((img) => {
        const matches = img.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (matches) {
          return {
            data: matches[2],
            mimeType: matches[1],
          };
        }
        return null;
      })
      .filter((img): img is ImageData => img !== null);

    const droppedImageData: ImageData[] = allDroppedFiles
      .filter((file) => file.isImage && file.dataUrl && !file.error && !file.isLoading)
      .map((file) => {
        const matches = file.dataUrl!.match(/^data:([^;]+);base64,(.+)$/);
        if (matches) {
          return {
            data: matches[2],
            mimeType: matches[1],
          };
        }
        return null;
      })
      .filter((img): img is ImageData => img !== null);

    return [...pastedImageData, ...droppedImageData];
  }, [pastedImages, allDroppedFiles]);

  const takeWholeMessage = useCallback(
    (text: string): string => {
      const paths = allDroppedFiles
        .filter((file) => !file.isImage && !file.error && !file.isLoading)
        .map((file) => file.path);
      const given = [...paths, ...typedFiles(text)];
      if (given.length > 0) void window.electron.brandy.files.give(given);
      return withFiles(withQuote(quote, text, sessionId !== null), paths);
    },
    [allDroppedFiles, quote, sessionId]
  );

  const clearInputState = useCallback(() => {
    onQuoteDone?.();
    setDisplayValue('');
    setValue('');
    setPastedImages([]);
    if (draftRef) {
      draftRef.current = '';
    }
    if (onFilesProcessed && droppedFiles.length > 0) {
      onFilesProcessed();
    }
    if (localDroppedFiles.length > 0) {
      setLocalDroppedFiles([]);
    }
  }, [
    draftRef,
    droppedFiles.length,
    localDroppedFiles.length,
    onFilesProcessed,
    setLocalDroppedFiles,
    onQuoteDone,
  ]);

  /** Says why, for a few seconds, when a message cannot hold more pictures. */
  const hasRoomForPictures = (count: number): boolean => {
    if (pastedImages.length + count <= MAX_IMAGES_PER_MESSAGE) return true;
    setPastedImages((prev) => [
      ...prev,
      {
        id: `error-${Date.now()}`,
        dataUrl: '',
        isLoading: false,
        error: `A message can hold ${MAX_IMAGES_PER_MESSAGE} pictures`,
      },
    ]);
    const timeoutId = setTimeout(() => {
      setPastedImages((prev) => prev.filter((img) => !img.id.startsWith('error-')));
      timeoutRefsRef.current.delete(timeoutId);
    }, 5000);
    timeoutRefsRef.current.add(timeoutId);
    return false;
  };

  const addScreenshot = async (picture: string) => {
    if (!hasRoomForPictures(1)) return;
    trackFileAttached('file');
    const dataUrl = await compressImageDataUrl(picture, SCREENSHOT_SIDE);
    setPastedImages((prev) => [
      ...prev,
      { id: `img-${window.crypto.randomUUID()}`, dataUrl, isLoading: false },
    ]);
    textAreaRef.current?.focus();
  };

  const addFolder = (chosen: string) => {
    const path = asFolder(chosen);
    trackFileAttached('file');
    setLocalDroppedFiles((prev) =>
      prev.some((file) => file.path === path)
        ? prev
        : [
            ...prev,
            { id: `folder-${path}`, path, name: folderName(path), type: '', isImage: false },
          ]
    );
    textAreaRef.current?.focus();
  };

  const handlePaste = async (evt: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (isRecording) return;

    const files = Array.from(evt.clipboardData.files || []);
    const imageFiles = files.filter((file) => file.type.startsWith('image/'));

    if (imageFiles.length === 0) {
      const html = evt.clipboardData.getData('text/html');
      if (html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const hasLinks = doc.querySelectorAll('a[href]').length > 0;
        if (hasLinks) {
          const markdown = turndown.turndown(doc.body).trim();
          if (markdown) {
            evt.preventDefault();
            const textarea = textAreaRef.current;
            if (textarea) {
              const start = textarea.selectionStart;
              const end = textarea.selectionEnd;
              const newValue =
                displayValue.substring(0, start) + markdown + displayValue.substring(end);
              const cursorPos = start + markdown.length;
              applyInputValue(newValue);
              setHasUserTyped(true);
              checkForMentionOrSlash(newValue, cursorPos, textarea);
              requestAnimationFrame(() => {
                textarea.selectionStart = textarea.selectionEnd = cursorPos;
              });
            }
          }
        }
      }
      return;
    }

    if (!hasRoomForPictures(imageFiles.length)) return;

    evt.preventDefault();

    // Process each image file
    const newImages: PastedImage[] = [];

    for (const file of imageFiles) {
      const imageId = `img-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      // Add the image with loading state
      newImages.push({
        id: imageId,
        dataUrl: '',
        isLoading: true,
      });

      // Process the image asynchronously
      const reader = new FileReader();
      reader.onload = async (e) => {
        const dataUrl = e.target?.result as string;
        if (dataUrl) {
          const compressedDataUrl = await compressImageDataUrl(dataUrl);
          setPastedImages((prev) =>
            prev.map((img) =>
              img.id === imageId ? { ...img, dataUrl: compressedDataUrl, isLoading: false } : img
            )
          );
        }
      };
      reader.onerror = () => {
        console.error('Failed to read image file:', file.name);
        setPastedImages((prev) =>
          prev.map((img) =>
            img.id === imageId
              ? { ...img, error: intl.formatMessage(i18n.failedToReadImage), isLoading: false }
              : img
          )
        );
      };
      reader.readAsDataURL(file);
    }

    // Add all new images to the existing list
    setPastedImages((prev) => [...prev, ...newImages]);
  };

  // Handlers for composition events, which are crucial for proper IME behavior
  const handleCompositionStart = () => {
    setIsComposing(true);
  };

  const handleCompositionEnd = () => {
    setIsComposing(false);
  };

  const handleHistoryNavigation = (evt: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isUp = evt.key === 'ArrowUp';
    const isDown = evt.key === 'ArrowDown';

    // Only handle up/down keys with Cmd/Ctrl modifier
    if ((!isUp && !isDown) || !(evt.metaKey || evt.ctrlKey) || evt.altKey || evt.shiftKey) {
      return;
    }

    // Only prevent history navigation if the user has actively typed something
    // This allows history navigation when text is populated from history or other sources
    // but prevents it when the user is actively editing text
    if (hasUserTyped && displayValue.trim() !== '') {
      return;
    }

    evt.preventDefault();

    // Get global history once to avoid multiple calls
    const globalHistory = LocalMessageStorage.getRecentMessages() || [];

    // Save current input if we're just starting to navigate history
    if (historyIndex === -1) {
      setSavedInput(displayValue || '');
      setIsInGlobalHistory(commandHistory.length === 0);
    }

    // Determine which history we're using
    const currentHistory = isInGlobalHistory ? globalHistory : commandHistory;
    let newIndex = historyIndex;
    let newValue = '';

    // Handle navigation
    if (isUp) {
      // Moving up through history
      if (newIndex < currentHistory.length - 1) {
        // Still have items in current history
        newIndex = historyIndex + 1;
        newValue = currentHistory[newIndex];
      } else if (!isInGlobalHistory && globalHistory.length > 0) {
        // Switch to global history
        setIsInGlobalHistory(true);
        newIndex = 0;
        newValue = globalHistory[newIndex];
      }
    } else {
      // Moving down through history
      if (newIndex > 0) {
        // Still have items in current history
        newIndex = historyIndex - 1;
        newValue = currentHistory[newIndex];
      } else if (isInGlobalHistory && commandHistory.length > 0) {
        // Switch to chat history
        setIsInGlobalHistory(false);
        newIndex = commandHistory.length - 1;
        newValue = commandHistory[newIndex];
      } else {
        // Return to original input
        newIndex = -1;
        newValue = savedInput;
      }
    }

    // Update display if we have a new value
    if (newIndex !== historyIndex) {
      setHistoryIndex(newIndex);
      applyInputValue((newIndex === -1 ? savedInput : newValue) || '');
      // Reset hasUserTyped when we populate from history
      setHasUserTyped(false);
    }
  };

  const handleInterruptionAndQueue = () => {
    if (!isSubmissionBusy || !hasSubmittableContent) {
      return false;
    }

    const imageData = convertImagesToImageData();
    const contentToQueue = takeWholeMessage(displayValue.trim());

    const interruptionMatch = isLoading ? detectInterruption(displayValue.trim()) : null;

    if (interruptionMatch && interruptionMatch.shouldInterrupt) {
      setLastInterruption(interruptionMatch.matchedText);
      if (onStop) onStop();
      pauseRemainingQueue();

      // For interruptions, we need to queue the message to be sent after the stop completes
      // rather than trying to send it immediately while the system is still loading
      const interruptionMessage: QueuedMessage = {
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        content: contentToQueue,
        timestamp: Date.now(),
        images: imageData,
      };

      // Add the interruption message to the front of the queue so it gets sent first
      setQueuedMessages((prev) => [interruptionMessage, ...prev]);

      clearInputState();
      return true;
    }

    const newMessage: QueuedMessage = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      content: contentToQueue,
      timestamp: Date.now(),
      images: imageData,
    };
    setQueuedMessages((prev) => {
      const newQueue = [...prev, newMessage];
      // If adding to an empty queue, reset the paused state
      if (prev.length === 0) {
        queuePausedRef.current = false;
        setLastInterruption(null);
      }
      return newQueue;
    });
    clearInputState();
    return true;
  };

  const canSubmit =
    !isSubmissionBusy &&
    !queueProcessingBlocked &&
    (displayValue.trim() ||
      pastedImages.some((img) => img.dataUrl && !img.error && !img.isLoading) ||
      allDroppedFiles.some((file) => !file.error && !file.isLoading));

  const performSubmit = useCallback(
    (text?: string) => {
      const imageData = convertImagesToImageData();
      const textToSend = takeWholeMessage(text ?? displayValue.trim());

      if (textToSend || imageData.length > 0) {
        // Store original message in history
        if (displayValue.trim()) {
          LocalMessageStorage.addMessage(displayValue);
        } else {
          const droppedFilePaths = allDroppedFiles
            .filter((file) => !file.isImage && !file.error && !file.isLoading)
            .map((file) => file.path);
          if (droppedFilePaths.length > 0) {
            LocalMessageStorage.addMessage(droppedFilePaths.join(' '));
          }
        }

        handleSubmit({ msg: textToSend, images: imageData });

        // Auto-resume queue after sending a NON-interruption message (if it was paused due to interruption)
        if (
          queuePausedRef.current &&
          lastInterruption &&
          textToSend &&
          !detectInterruption(textToSend)
        ) {
          queuePausedRef.current = false;
          setLastInterruption(null);
        }

        if (sessionId !== null) {
          clearInputState();
        }
        setHistoryIndex(-1);
        setSavedInput('');
        setIsInGlobalHistory(false);
        setHasUserTyped(false);
      }
    },
    [
      convertImagesToImageData,
      takeWholeMessage,
      displayValue,
      allDroppedFiles,
      handleSubmit,
      lastInterruption,
      clearInputState,
      sessionId,
    ]
  );

  const handleKeyDown = (evt: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionPopover.isOpen && mentionPopoverRef.current) {
      if (evt.key === 'ArrowDown') {
        evt.preventDefault();
        const displayFiles = mentionPopoverRef.current.getDisplayFiles();
        const maxIndex = Math.max(0, displayFiles.length - 1);
        setMentionPopover((prev) => ({
          ...prev,
          selectedIndex: Math.min(prev.selectedIndex + 1, maxIndex),
        }));
        return;
      }
      if (evt.key === 'ArrowUp') {
        evt.preventDefault();
        setMentionPopover((prev) => ({
          ...prev,
          selectedIndex: Math.max(prev.selectedIndex - 1, 0),
        }));
        return;
      }
      if (evt.key === 'Enter') {
        evt.preventDefault();
        mentionPopoverRef.current.selectFile(mentionPopover.selectedIndex);
        return;
      }
      if (evt.key === 'Escape') {
        evt.preventDefault();
        setMentionPopover((prev) => ({ ...prev, isOpen: false }));
        return;
      }
    }

    handleHistoryNavigation(evt);

    if (evt.key === 'Enter') {
      // should not trigger submit on Enter if it's composing (IME input in progress) or shift/alt(option) is pressed
      if (evt.shiftKey || isComposing) {
        // Allow line break for Shift+Enter, or during IME composition
        return;
      }

      if (evt.altKey) {
        applyInputValue(displayValue + '\n');
        return;
      }

      evt.preventDefault();

      // Handle interruption and queue logic
      if (handleInterruptionAndQueue()) {
        return;
      }

      if (canSubmit) {
        performSubmit();
      }
    }
  };

  const onFormSubmit = (e: React.FormEvent | React.MouseEvent) => {
    e.preventDefault();
    if (queueProcessingBlocked) {
      return;
    }
    if (isSubmissionBusy && hasSubmittableContent) {
      handleInterruptionAndQueue();
      return;
    }
    const canSubmit =
      !isSubmissionBusy &&
      !queueProcessingBlocked &&
      (displayValue.trim() ||
        pastedImages.some((img) => img.dataUrl && !img.error && !img.isLoading) ||
        allDroppedFiles.some((file) => !file.error && !file.isLoading));
    if (canSubmit) {
      performSubmit();
    }
  };

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    trackFileAttached('file');
    void addFiles(files);
    textAreaRef.current?.focus();
  };

  const handleMentionItemSelect = (itemText: string) => {
    // Replace the @ mention with the file path
    const beforeMention = displayValue.slice(0, mentionPopover.mentionStart);
    const afterMention = displayValue.slice(
      mentionPopover.mentionStart + 1 + mentionPopover.query.length
    );
    const newValue = `${beforeMention}${itemText}${afterMention}`;

    applyInputValue(newValue);
    setMentionPopover((prev) => ({ ...prev, isOpen: false }));
    textAreaRef.current?.focus();

    // Set cursor position after the inserted file path
    setTimeout(() => {
      if (textAreaRef.current) {
        const newCursorPosition = beforeMention.length + itemText.length;
        textAreaRef.current.setSelectionRange(newCursorPosition, newCursorPosition);
      }
    }, 0);
  };

  const hasSubmittableContent =
    displayValue.trim() ||
    pastedImages.some((img) => img.dataUrl && !img.error && !img.isLoading) ||
    allDroppedFiles.some((file) => !file.error && !file.isLoading);
  const isAnyImageLoading = pastedImages.some((img) => img.isLoading);
  const isAnyDroppedFileLoading = allDroppedFiles.some((file) => file.isLoading);
  const isSubmitButtonDisabled =
    !hasSubmittableContent ||
    isAnyImageLoading ||
    isAnyDroppedFileLoading ||
    isRecording ||
    isTranscribing ||
    queueProcessingBlocked ||
    chatState === ChatState.RestartingAgent;

  const getSubmitButtonTooltip = (): string => {
    if (queueProcessingBlocked) return intl.formatMessage(i18n.waitingForCancellation);
    if (isAnyImageLoading) return intl.formatMessage(i18n.waitingForImages);
    if (isAnyDroppedFileLoading) return intl.formatMessage(i18n.processingDroppedFiles);
    if (isRecording) return intl.formatMessage(i18n.recording);
    if (isTranscribing) return intl.formatMessage(i18n.transcribing);
    if (chatState === ChatState.RestartingAgent) return intl.formatMessage(i18n.restartingSession);
    if (!hasSubmittableContent) return intl.formatMessage(i18n.typeMessage);
    return intl.formatMessage(i18n.send);
  };

  // Queue management functions - no storage persistence, only in-memory
  const handleRemoveQueuedMessage = (messageId: string) => {
    if (sendNowInFlightMessageIdsRef.current.has(messageId)) return;
    clearPendingSendAfterStop(messageId);
    setQueuedMessages((prev) => prev.filter((msg) => msg.id !== messageId));
  };

  const handleClearQueue = () => {
    if (sendNowInFlightMessageIdsRef.current.size > 0) return;
    setQueuedMessages([]);
    clearQueueState();
  };

  const handleEditMessage = (messageId: string, newContent: string) => {
    if (sendNowInFlightMessageIdsRef.current.has(messageId)) return;
    setQueuedMessages((prev) =>
      prev.map((msg) => (msg.id === messageId ? { ...msg, content: newContent } : msg))
    );
  };

  const handleStopAndSend = async (messageId: string) => {
    const messageToSend = queuedMessages.find((msg) => msg.id === messageId);
    if (!messageToSend) return;
    if (queueProcessingBlocked) return;

    if (!isSubmissionBusy) {
      setQueuedMessages((prev) => removeQueuedMessage(prev, messageId));
      LocalMessageStorage.addMessage(messageToSend.content);
      handleSubmit({ msg: messageToSend.content, images: messageToSend.images });
      return;
    }

    if (onSteerQueuedMessage) {
      if (sendNowInFlightMessageIdsRef.current.has(messageId)) {
        return;
      }

      const wasQueuePausedBeforeSteer = queuePausedRef.current;
      pauseRemainingQueue();
      setSendNowInFlightMessage(messageId, true);
      try {
        const steerAccepted = await onSteerQueuedMessage({
          msg: messageToSend.content,
          images: messageToSend.images,
        });

        if (steerAccepted) {
          LocalMessageStorage.addMessage(messageToSend.content);
          clearPendingSendAfterStop(messageId);
          setQueuedMessages((prev) => {
            const newQueue = removeQueuedMessage(prev, messageId);
            if (newQueue.length === 0) {
              clearQueueState();
            } else {
              pauseRemainingQueue();
            }
            return newQueue;
          });
          return;
        }
      } finally {
        setSendNowInFlightMessage(messageId, false);
      }

      if (!isSubmissionBusyRef.current && !queueProcessingBlockedRef.current) {
        queuePausedRef.current = wasQueuePausedBeforeSteer;
        setQueuedMessages((prev) => {
          const newQueue = removeQueuedMessage(prev, messageId);
          if (newQueue.length === 0) {
            clearQueueState();
          }
          return newQueue;
        });
        LocalMessageStorage.addMessage(messageToSend.content);
        handleSubmit({ msg: messageToSend.content, images: messageToSend.images });
        return;
      }
    }

    sendAfterStopMessageIdRef.current = messageId;
    pauseRemainingQueue();
    setQueuedMessages((prev) => moveQueuedMessageToFront(prev, messageId));
    if (onStop) onStop();
  };

  const handleStop = () => {
    if (pauseQueueOnStop && queuedMessages.length > 0) {
      pauseRemainingQueue();
    }
    if (onStop) onStop();
  };

  const handleResumeQueue = () => {
    queuePausedRef.current = false;
    setLastInterruption(null);
    if (!isSubmissionBusy && !queueProcessingBlocked && queuedMessages.length > 0) {
      const nextMessage = queuedMessages[0];
      LocalMessageStorage.addMessage(nextMessage.content);
      handleSubmit({ msg: nextMessage.content, images: nextMessage.images });
      setQueuedMessages((prev) => {
        const newQueue = prev.slice(1);
        // If queue becomes empty after processing, clear the paused state
        if (newQueue.length === 0) {
          queuePausedRef.current = false;
          setLastInterruption(null);
        }
        return newQueue;
      });
    }
  };

  const busy = isSubmissionBusy || queueProcessingBlocked;
  /** A reply in a thread is mostly short, so its box is one line until more is typed. */
  const slim = place === 'thread' && !leading;
  /** Until the chat is open, the model of new chats would stand in for its own. */
  const opening =
    !!sessionId && !sessionModel && chatState === ChatState.LoadingConversation && !modelOverride;
  const chosen =
    effectiveModel && effectiveProvider
      ? { model: effectiveModel, provider: effectiveProvider }
      : null;
  const own: MenuItem[] = [
    {
      heading: `For this ${place === 'thread' ? 'thread' : 'chat'}`,
      icon: 'folder',
      label: 'Working folder',
      hint: folderName(currentWorkingDir),
      disabled: busy,
      onSelect: () => setSheet('folder'),
    },
  ];
  if (jobTools.tools?.length) {
    own.push({
      icon: 'tools',
      label: 'Extra tools',
      hint: `${jobTools.tools.filter((tool) => tool.on).length || 'None'} on`,
      onSelect: () => setSheet('tools'),
    });
  }

  return (
    <div
      className={cn('b-asker', !disableAnimation && 'page-transition')}
      data-drop-zone="true"
      onDrop={handleLocalDrop}
      onDragOver={handleLocalDragOver}
    >
      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFileInputChange}
        style={{ display: 'none' }}
        multiple
      />
      <PlanHint
        sessionId={sessionId}
        alsoNew={place === 'lead'}
        current={chosen}
        onChanged={setModelOverride}
      />
      <div className={cn('b-ask', slim && 'b-slim')}>
        {(queuedMessages.length > 0 || quote) && (
          <div className="b-ask-above">
            {queuedMessages.length > 0 && (
              <MessageQueue
                queuedMessages={queuedMessages}
                onRemoveMessage={handleRemoveQueuedMessage}
                onClearQueue={handleClearQueue}
                onStopAndSend={handleStopAndSend}
                onEditMessage={handleEditMessage}
                onTriggerQueueProcessing={() => {
                  if (!queuePausedRef.current) handleResumeQueue();
                }}
                editingMessageIdRef={editingMessageIdRef}
                sendingMessageIds={sendNowInFlightMessageIds}
                isPaused={queuePausedRef.current}
              />
            )}
            {quote && <Quoted text={quote} onRemove={() => onQuoteDone?.()} />}
          </div>
        )}
        <form onSubmit={onFormSubmit} className="b-ask-text">
          <textarea
            data-testid="chat-input"
            id="dynamic-textarea"
            dir={composerDir}
            aria-label={placeholder ?? getNavigationShortcutText(intl)}
            placeholder={isRecording ? '' : (placeholder ?? getNavigationShortcutText(intl))}
            value={displayValue}
            onChange={handleChange}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            ref={textAreaRef}
            rows={1}
            readOnly={isRecording || liveVoiceBlocksSubmission}
          />

          {/* Recording/transcribing status indicator (floats above the bottom bar) */}
          {(isRecording || isTranscribing) && (
            <p className="b-listening" role="status">
              {isRecording ? 'Listening' : 'Writing it down'}
            </p>
          )}
        </form>

        {(pastedImages.length > 0 || allDroppedFiles.length > 0) && (
          <ul className="b-added">
            {pastedImages.map((image) => (
              <Added
                key={image.id}
                name="Picture"
                picture={image.dataUrl}
                loading={image.isLoading}
                error={image.error}
                onRemove={() => handleRemovePastedImage(image.id)}
              />
            ))}
            {allDroppedFiles.map((file) => (
              <Added
                key={file.id}
                name={file.name}
                folder={isFolder(file.path)}
                picture={file.isImage ? file.dataUrl : undefined}
                loading={file.isLoading}
                error={file.error}
                onRemove={() => handleRemoveDroppedFile(file.id)}
              />
            ))}
          </ul>
        )}

        <div className="b-ask-start">
          <AddMenu
            onFiles={() => fileInputRef.current?.click()}
            onFolder={addFolder}
            onPicture={(picture) => void addScreenshot(picture)}
            more={own}
          />
          {leading}
        </div>
        <div className="b-ask-end">
          {liveVoice && (
            <LiveVoiceButton
              availability={liveVoice.availability}
              phase={liveVoice.phase}
              muted={liveVoice.muted}
              activeInAnotherSession={liveVoice.activeInAnotherSession}
              onStart={() => void liveVoice.start()}
              onStop={() => void liveVoice.stop()}
              onToggleMute={liveVoice.toggleMute}
              composerEmpty={
                displayValue.trim().length === 0 &&
                pastedImages.length === 0 &&
                allDroppedFiles.length === 0
              }
            />
          )}

          <IconBtn
            icon="mic"
            label={
              isRecording
                ? 'Stop listening'
                : isEnabled
                  ? 'Speak. Say “submit” on its own to send'
                  : 'Speak instead of type'
            }
            className={cn(isRecording && 'b-hot')}
            disabled={isTranscribing}
            onClick={() => {
              if (!isEnabled) {
                setSettingUpVoice(true);
              } else if (isRecording) {
                trackVoiceDictation('stop');
                stopRecording();
              } else {
                trackVoiceDictation('start');
                startRecording();
              }
            }}
          />

          {isLoading && !hasSubmittableContent ? (
            <button
              type="button"
              className="b-send b-halt"
              aria-label="Stop"
              title="Stop"
              onClick={handleStop}
            >
              <Icon name="stop" />
            </button>
          ) : (
            <button
              type="button"
              className="b-send"
              disabled={isSubmitButtonDisabled}
              aria-label={intl.formatMessage(i18n.send)}
              title={getSubmitButtonTooltip()}
              onClick={onFormSubmit}
            >
              <Icon name="up" />
            </button>
          )}
        </div>
      </div>

      <div className="b-ask-foot">
        {where}
        <PermissionSwitch sessionId={sessionId} />
        <span className="b-grow" />
        {modelOfAgent}
        {!opening && place === 'assistant' && (
          <BuddyModel sessionId={sessionId} current={chosen} busy={busy} />
        )}
        {!opening && !modelOfAgent && place !== 'assistant' && (
          <ModelMenu
            sessionId={sessionId}
            alsoNew={place === 'lead'}
            current={chosen}
            busy={busy}
            onChanged={setModelOverride}
          />
        )}
        {sessionId && !!contextLimit && (
          <RoomRing
            sessionId={sessionId}
            main={place === 'lead'}
            provider={effectiveProvider}
            model={effectiveModel}
            used={totalTokens ?? 0}
            limit={contextLimit}
            cost={accumulatedCost}
            busy={busy}
            onSumUp={() => handleSubmit({ msg: MANUAL_COMPACT_TRIGGER, images: [] })}
          />
        )}
      </div>
      <p className="b-ai-note">
        Brandy Agents uses AI and can make mistakes. Check important facts.
      </p>

      {settingUpVoice && <VoiceSheet onClose={() => setSettingUpVoice(false)} />}
      {sheet === 'folder' && (
        <FolderSheet
          folder={currentWorkingDir}
          onPick={async (newDir) => {
            await onWorkingDirChange(newDir);
            setWorkingDirOverride(newDir);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'tools' && jobTools.tools && (
        <ToolsSheet
          tools={jobTools.tools}
          busy={jobTools.busy}
          onSet={(tool, on) => void jobTools.set(tool, on)}
          onClose={() => setSheet(null)}
        />
      )}
      <MentionPopover
        ref={mentionPopoverRef}
        isOpen={mentionPopover.isOpen}
        isSlashCommand={mentionPopover.isSlashCommand}
        onClose={() => setMentionPopover((prev) => ({ ...prev, isOpen: false }))}
        onSelect={handleMentionItemSelect}
        position={mentionPopover.position}
        query={mentionPopover.query}
        selectedIndex={mentionPopover.selectedIndex}
        onSelectedIndexChange={(index) =>
          setMentionPopover((prev) => ({ ...prev, selectedIndex: index }))
        }
        workingDir={currentWorkingDir}
        sessionId={sessionId}
      />
    </div>
  );
}
