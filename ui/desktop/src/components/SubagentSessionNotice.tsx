import { defineMessages, useIntl } from '../i18n';
import { Btn } from './brandy/ui';

const i18n = defineMessages({
  notice: {
    id: 'subagentSessionNotice.notice',
    defaultMessage: 'This is the side job of another agent. It does not update by itself.',
  },
  loadLatestProgress: {
    id: 'subagentSessionNotice.loadLatestProgress',
    defaultMessage: 'Load latest progress',
  },
});

interface SubagentSessionNoticeProps {
  refreshing: boolean;
  onRefresh: () => void;
}

export function SubagentSessionNotice({ refreshing, onRefresh }: SubagentSessionNoticeProps) {
  const intl = useIntl();
  return (
    <div role="status" className="b-side-note">
      <p>{intl.formatMessage(i18n.notice)}</p>
      <Btn onClick={onRefresh} disabled={refreshing}>
        {intl.formatMessage(i18n.loadLatestProgress)}
      </Btn>
    </div>
  );
}
