import { useState, type RefObject } from 'react';
import MessageCopyLink from '../../MessageCopyLink';
import type { Message } from '../../../types/message';
import { cn } from '../../../utils';
import { formatMessageTimestamp } from '../../../utils/timeUtils';
import { MoreMenu, type MenuItem } from '../menu';
import { IconBtn } from '../ui';
import { timeAgo } from '../workflows/text';
import { DetailsSheet, hasDetails } from './DetailsSheet';
import { useReadAloud } from './readAloud';
import { ReportAnswerSheet } from './ReportAnswerSheet';
import { useTalk } from './talk';
import { useMinute } from './useMinute';

function When({ created }: { created: number }) {
  useMinute();
  const iso = new Date(created * 1000).toISOString();
  return (
    <time dateTime={iso} title={formatMessageTimestamp(created)}>
      {timeAgo(iso)}
    </time>
  );
}

/** When it was said and what can be done with it, while the user points at a message. */
export function MessageBar({
  message,
  text,
  contentRef,
  edit,
  more = [],
  answer,
}: {
  message: Message;
  /** Empty when there is nothing in it to copy or to answer. */
  text: string;
  contentRef: RefObject<HTMLDivElement | null>;
  edit?: { label: string; start: () => void };
  more?: MenuItem[];
  /** What an agent wrote, which can be reported. */
  answer?: string;
}) {
  const { reply, startThread, provider, lastAnswer, retry } = useTalk();
  const aloud = useReadAloud();
  const isLast = answer !== undefined && message.id === lastAnswer;
  const [details, setDetails] = useState(false);
  const [reporting, setReporting] = useState(false);
  const { usage, operationLogs = [] } = message.metadata;

  const items = [...more];
  if (startThread && text) {
    items.push({
      icon: 'threads',
      label: 'Start a thread from this',
      onSelect: () => startThread(text),
    });
  }
  if (hasDetails(usage, operationLogs)) {
    items.push({ icon: 'info', label: 'Details', onSelect: () => setDetails(true) });
  }
  if (answer !== undefined) {
    items.push({
      icon: 'shield',
      label: 'Report this answer',
      onSelect: () => setReporting(true),
    });
  }

  return (
    <div className={cn('b-acts-room', isLast && 'b-last')}>
      <div className="b-acts" role="group" aria-label="This message">
        <When created={message.created} />
        {reply && text && (
          <IconBtn icon="reply" label="Reply to this" onClick={() => reply(text)} />
        )}
        {text && <MessageCopyLink text={text} contentRef={contentRef} />}
        {answer && aloud && (
          <IconBtn
            icon={aloud.reading ? 'stop' : 'speak'}
            label={aloud.reading ? 'Stop reading' : 'Read aloud'}
            onClick={() => aloud.toggle(contentRef.current?.innerText ?? answer)}
          />
        )}
        {isLast && retry && <IconBtn icon="refresh" label="Try again" onClick={retry} />}
        {edit && <IconBtn icon="edit" label={edit.label} title="Edit" onClick={edit.start} />}
        {items.length > 0 && <MoreMenu label="More" items={items} />}
      </div>
      {details && (
        <DetailsSheet
          usage={usage}
          logs={operationLogs}
          provider={provider}
          onClose={() => setDetails(false)}
        />
      )}
      {reporting && answer !== undefined && (
        <ReportAnswerSheet answer={answer} onClose={() => setReporting(false)} />
      )}
    </div>
  );
}
