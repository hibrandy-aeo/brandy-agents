import { useRef, useState, type MutableRefObject } from 'react';
import { getTextDirection } from '../utils/textDirection';
import type { ImageData } from '../types/message';
import { Btn, IconBtn } from './brandy/ui';

export interface QueuedMessage {
  id: string;
  content: string;
  timestamp: number;
  images: ImageData[];
}

interface MessageQueueProps {
  queuedMessages: QueuedMessage[];
  onRemoveMessage: (id: string) => void;
  onClearQueue: () => void;
  onStopAndSend?: (messageId: string) => void;
  onEditMessage?: (messageId: string, newContent: string) => void;
  onTriggerQueueProcessing?: () => void;
  editingMessageIdRef?: MutableRefObject<string | null>;
  sendingMessageIds?: ReadonlySet<string>;
  isPaused?: boolean;
}

/** What was written while the agent was busy. It goes out by itself once the agent is ready. */
export function MessageQueue({
  queuedMessages,
  onRemoveMessage,
  onClearQueue,
  onStopAndSend,
  onEditMessage,
  onTriggerQueueProcessing,
  editingMessageIdRef,
  sendingMessageIds,
  isPaused = false,
}: MessageQueueProps) {
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const triggerRef = useRef(onTriggerQueueProcessing);
  triggerRef.current = onTriggerQueueProcessing;
  const isSending = (id: string) => sendingMessageIds?.has(id) ?? false;

  if (queuedMessages.length === 0) return null;

  const startEditing = ({ id, content }: QueuedMessage) => {
    if (isSending(id)) return;
    setEditing({ id, text: content });
    if (editingMessageIdRef) editingMessageIdRef.current = id;
  };
  const save = () => {
    if (!editing?.text.trim()) return;
    onEditMessage?.(editing.id, editing.text);
    stopEditing();
  };
  const stopEditing = () => {
    setEditing(null);
    if (editingMessageIdRef) editingMessageIdRef.current = null;
    setTimeout(() => triggerRef.current?.(), 100);
  };

  return (
    <section className="b-held" aria-label="Messages waiting to be sent">
      <header>
        <p>
          {isPaused
            ? 'On hold since you stopped. Send one, or write a new message, and the rest follow.'
            : 'Sent as soon as the agent is ready'}
        </p>
        {queuedMessages.length > 1 && (
          <button
            type="button"
            className="b-link"
            disabled={queuedMessages.some(({ id }) => isSending(id))}
            onClick={onClearQueue}
          >
            Remove all
          </button>
        )}
      </header>
      <ol>
        {queuedMessages.map((message) => {
          const sending = isSending(message.id);
          if (editing?.id === message.id) {
            return (
              <li key={message.id} className="b-held-edit">
                <textarea
                  aria-label="Waiting message"
                  value={editing.text}
                  dir={getTextDirection(editing.text) ?? undefined}
                  rows={Math.min(Math.ceil(editing.text.length / 60) || 1, 4)}
                  disabled={sending}
                  autoFocus
                  onChange={(event) => setEditing({ id: message.id, text: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') stopEditing();
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      save();
                    }
                  }}
                />
                <Btn onClick={stopEditing}>Cancel</Btn>
                <Btn look="primary" disabled={sending || !editing.text.trim()} onClick={save}>
                  Save
                </Btn>
              </li>
            );
          }
          return (
            <li key={message.id}>
              <p dir={getTextDirection(message.content) ?? undefined} title={message.content}>
                {message.content || 'A picture'}
              </p>
              {onStopAndSend && (
                <IconBtn
                  icon="up"
                  label="Send it now"
                  disabled={sending || editing !== null}
                  onClick={() => onStopAndSend(message.id)}
                />
              )}
              <IconBtn
                icon="edit"
                label="Change it"
                disabled={sending}
                onClick={() => startEditing(message)}
              />
              <IconBtn
                icon="x"
                label="Remove it"
                disabled={sending}
                onClick={() => onRemoveMessage(message.id)}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
