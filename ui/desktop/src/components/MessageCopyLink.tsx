import { useEffect, useState } from 'react';
import { defineMessages, useIntl } from '../i18n';
import { copyRich } from './brandy/job/copy';
import { IconBtn } from './brandy/ui';

const i18n = defineMessages({
  copied: {
    id: 'messageCopyLink.copied',
    defaultMessage: 'Copied',
  },
  copy: {
    id: 'messageCopyLink.copy',
    defaultMessage: 'Copy',
  },
});

interface MessageCopyLinkProps {
  text: string;
  contentRef: React.RefObject<HTMLDivElement | null>;
}

export default function MessageCopyLink({ text, contentRef }: MessageCopyLinkProps) {
  const intl = useIntl();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <IconBtn
      icon={copied ? 'check' : 'copy'}
      label={intl.formatMessage(copied ? i18n.copied : i18n.copy)}
      onClick={() => void copyRich(text, contentRef.current).then(() => setCopied(true))}
    />
  );
}
