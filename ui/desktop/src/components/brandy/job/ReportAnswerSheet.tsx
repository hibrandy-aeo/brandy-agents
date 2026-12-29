import { useState } from 'react';
import { MailSheet } from '../MailSheet';
import { modelName } from '../modelNames';
import { Choice, Field } from '../ui';
import { useTalk } from './talk';

const REASONS = ['Wrong or made up', 'Harmful', 'Something else'] as const;
type Reason = (typeof REASONS)[number];

/** Tells the makers of the app about a bad answer, in a mail that the user sees before it goes. */
export function ReportAnswerSheet({ answer, onClose }: { answer: string; onClose: () => void }) {
  const { provider, model } = useTalk();
  const [reason, setReason] = useState<Reason>(REASONS[0]);
  const [words, setWords] = useState('');
  const [withAnswer, setWithAnswer] = useState(false);

  const report = [
    'About: an answer of the AI',
    `Kind of problem: ${reason}`,
    words.trim(),
    `App version: ${window.electron.getVersion()}`,
    model && `AI model: ${modelName(model)}${provider ? ` (${provider})` : ''}`,
    withAnswer && answer && `The answer:\n${answer}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return (
    <MailSheet title="Report this answer" text={report} onClose={onClose}>
      <div className="b-form">
        <Choice
          label="Kind of problem"
          value={reason}
          onChange={setReason}
          options={REASONS.map((value) => ({ value, label: value }))}
        />
        <Field label="What is wrong with it? (optional)">
          <textarea
            rows={3}
            className="b-input b-area"
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        </Field>
        {answer && (
          <label className="b-check">
            <input
              type="checkbox"
              checked={withAnswer}
              onChange={(event) => setWithAnswer(event.target.checked)}
            />
            <span>Add the answer’s text. Leave it out if it holds private details.</span>
          </label>
        )}
      </div>
    </MailSheet>
  );
}
