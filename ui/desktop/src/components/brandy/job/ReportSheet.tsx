import { useState } from 'react';
import { getDiagnosticsReport } from '../../../acp/diagnostics';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { MailSheet } from '../MailSheet';
import { Btn, Sheet } from '../ui';

const REPORT = 'Brandy Agents report.json';

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Everything someone needs to find out what went wrong in one job, as a file. */
export function ReportSheet({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [step, setStep] = useState<'ask' | 'saving' | 'saved'>('ask');

  const save = async () => {
    setStep('saving');
    try {
      const { logs, ...report } = await getDiagnosticsReport(sessionId, 'full');
      // The model log is shared by all jobs, so it could carry words from another client's job.
      const ownLogs = { cli: logs.cli };
      download(REPORT, `${JSON.stringify({ ...report, logs: ownLogs }, null, 2)}\n`);
      setStep('saved');
    } catch (error) {
      setStep('ask');
      toastError({
        title: 'Could not make the report',
        msg: errorMessage(error, 'Try again in a moment.'),
      });
    }
  };

  if (step === 'saved') {
    return (
      <MailSheet
        title="The report is saved"
        text={`About: a chat that went wrong\n\nThe report is attached.\n\nApp version: ${window.electron.getVersion()}`}
        onClose={onClose}
      >
        <p className="b-sheet-p">
          Want us to look at it? Attach the file “{REPORT}” from your downloads to the email
          yourself.
        </p>
      </MailSheet>
    );
  }

  return (
    <Sheet label="Save a report" onClose={onClose}>
      <h2 className="b-h2">Save a report</h2>
      <p className="b-sheet-p">
        One file that shows what happened in this chat. Send it to whoever helps you.
      </p>
      <ul className="b-says">
        <li>Everything written in this chat</li>
        <li>Your settings, schedules, app version and kind of computer</li>
        <li>The app’s latest log entries</li>
      </ul>
      <p className="b-sheet-p">
        Nothing is sent from here. Read it first if the chat holds private details.
      </p>
      <div className="b-act b-end">
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn look="primary" disabled={step === 'saving'} onClick={() => void save()}>
          {step === 'saving' ? 'Making the report' : 'Save the report'}
        </Btn>
      </div>
    </Sheet>
  );
}
