import { useState, type ReactNode } from 'react';
import { HELP, mailTo, SUBJECT } from './mail';
import { Btn, IconBtn, Problem, Sheet } from './ui';

const copy = (text: string) => navigator.clipboard.writeText(text);

function Line({ name, value }: { name: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
      <IconBtn
        icon={copied ? 'check' : 'copy'}
        label={copied ? 'Copied' : `Copy the ${name.toLowerCase()}`}
        className="b-sm"
        onClick={() => void copy(value).then(() => setCopied(true))}
      />
    </div>
  );
}

/** A mail to the people behind the app. It works without a mail program too: everything can be copied. */
export function MailSheet({
  title,
  text,
  onClose,
  children,
}: {
  title: string;
  text: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [step, setStep] = useState<'write' | 'opened' | 'failed'>('write');
  const [copied, setCopied] = useState('');

  const open = () =>
    window.electron.openExternal(mailTo(text)).then(
      (result) => setStep(result === 'opened' ? 'opened' : 'failed'),
      () => setStep('failed')
    );

  return (
    <Sheet label={title} onClose={onClose}>
      <h2 className="b-h2">{title}</h2>
      <p className="b-sheet-p">
        This opens an email in your own mail program. Nothing is sent until you send it there.
      </p>
      <dl className="b-mailto">
        <Line name="Address" value={HELP} />
        <Line name="Subject" value={SUBJECT} />
      </dl>
      {children}
      <div aria-live="polite">
        {step === 'opened' && (
          <p className="b-sheet-p">
            Your mail program should be open now. If it is not, copy the address, the subject and
            the text into any email, also one in your browser.
          </p>
        )}
        {step === 'failed' && (
          <Problem>
            No mail program opened. Copy the address, the subject and the text into any email, also
            one in your browser.
          </Problem>
        )}
      </div>
      <div className="b-act b-end">
        <Btn onClick={onClose}>{step === 'opened' ? 'Close' : 'Cancel'}</Btn>
        <Btn
          icon={copied === text ? 'check' : 'copy'}
          onClick={() => void copy(text).then(() => setCopied(text))}
        >
          {copied === text ? 'Copied' : 'Copy the text'}
        </Btn>
        <Btn look="primary" onClick={() => void open()}>
          Open the email
        </Btn>
      </div>
    </Sheet>
  );
}
