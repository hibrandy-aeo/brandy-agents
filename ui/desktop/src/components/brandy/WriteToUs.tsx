import { useState } from 'react';
import { stopWriting, TOPICS, useLetter, type Letter, type Topic } from './mail';
import { MailSheet } from './MailSheet';
import { Choice, Field } from './ui';

const ASKS: Record<Topic, string> = {
  'Something is wrong': 'What did you do, and what happened?',
  'An idea': 'What would help you?',
  'A question': 'What would you like to know?',
};

function LetterSheet({ letter }: { letter: Letter }) {
  const [topic, setTopic] = useState<Topic>(letter.topic);
  const [words, setWords] = useState('');
  const text = [
    `About: ${topic}`,
    words.trim(),
    `App version: ${window.electron.getVersion()}`,
    letter.details,
  ]
    .filter(Boolean)
    .join('\n\n');

  return (
    <MailSheet title="Write to us" text={text} onClose={stopWriting}>
      <div className="b-form">
        <Choice
          label="What is it about?"
          value={topic}
          onChange={setTopic}
          options={TOPICS.map((value) => ({ value, label: value }))}
        />
        <Field label={ASKS[topic]}>
          <textarea
            rows={4}
            className="b-input b-area"
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        </Field>
        <p className="b-dim">
          The app adds its version{letter.details ? ' and the details of the problem' : ''}, and
          nothing else.
        </p>
      </div>
    </MailSheet>
  );
}

export function WriteToUs() {
  const letter = useLetter();
  return letter && <LetterSheet letter={letter} />;
}
