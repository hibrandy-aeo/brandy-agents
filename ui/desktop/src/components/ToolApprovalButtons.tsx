import { useState } from 'react';
import { Btn } from './brandy/ui';
import type { Permission } from '../types/permissions';
import { resolveAcpPermissionRequest, usePermissionAnswer } from '../acp/permissionRequests';
import { defineMessages, useIntl } from '../i18n';

const i18n = defineMessages({
  allowOnce: {
    id: 'toolApprovalButtons.allowOnce',
    defaultMessage: 'Allow once',
  },
  alwaysAllow: {
    id: 'toolApprovalButtons.alwaysAllow',
    defaultMessage: 'Always allow',
  },
  deny: {
    id: 'toolApprovalButtons.deny',
    defaultMessage: 'Don’t',
  },
  allowedOnce: {
    id: 'toolApprovalButtons.allowedOnce',
    defaultMessage: 'Allowed once',
  },
  alwaysAllowed: {
    id: 'toolApprovalButtons.alwaysAllowed',
    defaultMessage: 'Always allowed',
  },
  denied: {
    id: 'toolApprovalButtons.denied',
    defaultMessage: 'Never allowed',
  },
  deniedOnce: {
    id: 'toolApprovalButtons.deniedOnce',
    defaultMessage: 'Not allowed',
  },
  cancelled: {
    id: 'toolApprovalButtons.cancelled',
    defaultMessage: 'Cancelled',
  },
  staleApprovalRequest: {
    id: 'toolApprovalButtons.staleApprovalRequest',
    defaultMessage: 'This question is over. The agent has already moved on.',
  },
});

export interface ToolApprovalData {
  generation?: string;
  id: string;
  prompt?: string;
  sessionId: string;
}

/** What the user said to a question, once there is an answer. */
export function ToolApprovalAnswer({ generation }: { generation?: string }) {
  const intl = useIntl();
  const answer = usePermissionAnswer(generation);
  if (!answer) return null;
  const words: Record<Permission, string> = {
    allow_once: intl.formatMessage(i18n.allowedOnce),
    always_allow: intl.formatMessage(i18n.alwaysAllowed),
    always_deny: intl.formatMessage(i18n.denied),
    deny_once: intl.formatMessage(i18n.deniedOnce),
    cancel: intl.formatMessage(i18n.cancelled),
  };
  return <small>{words[answer]}</small>;
}

export default function ToolApprovalButtons({ data }: { data: ToolApprovalData }) {
  const intl = useIntl();
  const { generation, id, prompt, sessionId } = data;
  const [isOver, setIsOver] = useState(false);

  const answer = (action: Permission) =>
    setIsOver(!resolveAcpPermissionRequest(sessionId, id, generation, action));

  return (
    <>
      <div className="b-act">
        <Btn look="ink" icon="check" onClick={() => answer('allow_once')}>
          {intl.formatMessage(i18n.allowOnce)}
        </Btn>
        {!prompt && (
          <Btn onClick={() => answer('always_allow')}>{intl.formatMessage(i18n.alwaysAllow)}</Btn>
        )}
        <Btn onClick={() => answer('deny_once')}>{intl.formatMessage(i18n.deny)}</Btn>
      </div>
      {isOver && <p role="alert">{intl.formatMessage(i18n.staleApprovalRequest)}</p>}
    </>
  );
}
