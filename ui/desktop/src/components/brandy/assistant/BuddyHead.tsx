import { useState } from 'react';
import { toastError } from '../../../toasts';
import type { Message } from '../../../types/message';
import type { Session } from '../../../types/session';
import { errorMessage } from '../../../utils/conversionUtils';
import { conversationText } from '../job/documents';
import { ReportSheet } from '../job/ReportSheet';
import { TechnicalDetails } from '../job/TechnicalDetails';
import { saveConversation } from '../jobs';
import { MoreMenu } from '../menu';
import { Face, Icon, IconBtn } from '../ui';
import { startOver, staysHere } from './buddy';
import { BUDDY } from './role';
import { toggleSide } from './side';

/** Above the chat with Buddy. It always says where the words go. */
export function BuddyHead({ session, messages = [] }: { session?: Session; messages?: Message[] }) {
  const [open, setOpen] = useState<'details' | 'report' | null>(null);
  const here = staysHere(session?.provider_name);
  const again = () =>
    startOver().catch((error) =>
      toastError({ title: 'It did not start', msg: errorMessage(error, 'Try again.') })
    );

  return (
    <header className="b-job-h b-buddy-h">
      <Face agent={BUDDY} className="b-xs" />
      <h1>{BUDDY}</h1>
      {session && (
        <MoreMenu
          label="More for Buddy"
          align="start"
          items={[
            {
              icon: 'edit',
              label: 'Start a new conversation',
              disabled: messages.length === 0,
              onSelect: () => void again(),
            },
            {
              icon: 'download',
              label: 'Save the conversation',
              onSelect: () => void saveConversation(BUDDY, conversationText(BUDDY, messages)),
            },
            {
              icon: 'settings',
              label: 'Technical details',
              onSelect: () => setOpen('details'),
            },
            {
              icon: 'download',
              label: 'Save a report of a problem',
              onSelect: () => setOpen('report'),
            },
          ]}
        />
      )}
      <span className="b-grow" />
      {session && (
        <span
          className="b-buddy-runs"
          title={
            here
              ? 'What you write here stays on this computer.'
              : 'What you write here goes to the service of the model you chose, to get an answer.'
          }
        >
          <Icon name={here ? 'lock' : 'globe'} className="b-s" />
          {here ? 'Stays on this computer' : 'Runs online'}
        </span>
      )}
      <IconBtn
        icon="side"
        label="Show what needs you"
        className="b-side-btn"
        onClick={toggleSide}
      />
      {open === 'details' && (
        <TechnicalDetails sessionId={session!.id} onClose={() => setOpen(null)} />
      )}
      {open === 'report' && <ReportSheet sessionId={session!.id} onClose={() => setOpen(null)} />}
    </header>
  );
}
