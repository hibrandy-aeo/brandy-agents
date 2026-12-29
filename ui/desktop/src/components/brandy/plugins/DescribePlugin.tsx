import { useState } from 'react';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Field, Problem, Sheet } from '../ui';
import type { Written } from './CreatePlugin';
import { draftPlugin } from './draftPlugin';

const EXAMPLES = [
  {
    label: 'Everything for a product launch',
    words:
      'For a product launch: one skill that writes the announcement post for LinkedIn, one that writes the email to customers, and one that checks both against our facts before they go out.',
  },
  {
    label: 'Our client reports',
    words:
      'Every month I report to clients. One skill turns the exports into a one-page summary with the three numbers that matter, another writes the email that goes with it.',
  },
];
const SHORTEST = 15;

export function DescribePlugin({
  onWritten,
  onClose,
}: {
  onWritten: (written: Written) => void;
  onClose: () => void;
}) {
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const write = async () => {
    setBusy(true);
    setProblem('');
    try {
      onWritten(await draftPlugin(words));
    } catch (e) {
      setProblem(errorMessage(e, 'Your AI model did not answer. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Sheet label="Create with Brandy" onClose={onClose} size="wide">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void write();
        }}
      >
        <h2 className="b-h2">Create with Brandy</h2>
        <p className="b-sheet-p">
          Say what your agents should be able to do. Brandy writes the plugin, and you read it
          before it is saved.
        </p>
        <Field label="What should it do?">
          <textarea
            className="b-input b-area"
            data-first
            rows={6}
            value={words}
            disabled={busy}
            placeholder="Describe the jobs, or paste a guide that you follow today."
            onChange={(e) => setWords(e.target.value)}
          />
        </Field>
        <div className="b-links">
          {EXAMPLES.map((example) => (
            <button
              key={example.label}
              type="button"
              disabled={busy}
              onClick={() => setWords(example.words)}
            >
              {example.label}
            </button>
          ))}
        </div>
        {problem && <Problem>{problem}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn look="primary" type="submit" disabled={busy || words.trim().length < SHORTEST}>
            {busy ? 'Writing…' : 'Write the plugin'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
