import React from 'react';
import type { Message, SystemNotificationContent } from '../../types/message';
import { WEB_PROTOCOLS } from '../../utils/urlSecurity';
import { defineMessages, useIntl } from '../../i18n';
import { Btn } from '../brandy/ui';

const i18n = defineMessages({
  insufficientCredits: {
    id: 'creditsExhaustedNotification.insufficientCredits',
    defaultMessage: 'Your AI provider needs a top-up',
  },
  addCredits: {
    id: 'creditsExhaustedNotification.addCredits',
    defaultMessage: 'Add credits',
  },
});

interface CreditsExhaustedNotificationProps {
  notification: SystemNotificationContent;
}

function getValidatedTopUpUrl(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const rawUrl = (data as Record<string, unknown>).top_up_url;
  if (typeof rawUrl !== 'string') {
    return null;
  }

  const url = rawUrl.trim();
  if (!url) {
    return null;
  }

  try {
    const parsedUrl = new URL(url);
    if (!WEB_PROTOCOLS.includes(parsedUrl.protocol)) {
      return null;
    }
    return parsedUrl.toString();
  } catch {
    return null;
  }
}

export const CreditsExhaustedNotification: React.FC<CreditsExhaustedNotificationProps> = ({
  notification,
}) => {
  const intl = useIntl();
  const topUpUrl = getValidatedTopUpUrl(notification.data);

  const handleTopUp = () => {
    if (topUpUrl) {
      window.electron.openExternal(topUpUrl);
    }
  };

  return (
    <div className="b-tool b-asks">
      <div className="b-tool-in">
        <p className="b-tool-t">{intl.formatMessage(i18n.insufficientCredits)}</p>
        <p>{notification.msg}</p>
        {topUpUrl && (
          <div className="b-act">
            <Btn look="primary" icon="out" onClick={handleTopUp}>
              {intl.formatMessage(i18n.addCredits)}
            </Btn>
          </div>
        )}
      </div>
    </div>
  );
};

export function getCreditsExhaustedNotification(
  message: Message
): SystemNotificationContent | undefined {
  return message.content.find(
    (content): content is SystemNotificationContent & { type: 'systemNotification' } =>
      content.type === 'systemNotification' && content.notificationType === 'creditsExhausted'
  );
}
