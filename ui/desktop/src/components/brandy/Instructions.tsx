import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { toastError, toastSuccess } from '../../toasts';
import { errorMessage } from '../../utils/conversionUtils';
import { Btn, Field } from './ui';
import { saveInstructions, useInstructions } from './workflows/store';

// Looking something up on another page must not cost what was typed here.
let unsavedInstructions: string | null = null;

const STARTERS = [
  'Write in British English.',
  'Keep sentences short and plain.',
  'Always give me two versions to pick from.',
  'Say where every number comes from.',
  'Ask me one question at a time.',
];

/** What the user wants from every agent, in their own words. */
export function Instructions() {
  const saved = useInstructions();
  const [text, setText] = useState(unsavedInstructions);
  const value = text ?? saved;
  useEffect(() => {
    unsavedInstructions = text;
  }, [text]);
  const save = async () => {
    try {
      await saveInstructions(value.trim());
      setText(null);
      toastSuccess({ title: 'Instructions saved', msg: 'Every new chat follows them.' });
    } catch (e) {
      toastError({ title: 'Could not save them', msg: errorMessage(e, 'Try again.') });
    }
  };
  return (
    <form
      className="b-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field
        label="What should every agent know and do?"
        help="Every agent reads this in every chat, for all your brands."
      >
        <textarea
          className="b-input b-area"
          rows={12}
          value={value}
          placeholder={
            'I run the marketing alone, so keep plans small.\nWrite in British English.\nNever use exclamation marks.'
          }
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <div className="b-links">
        {STARTERS.filter((line) => !value.includes(line)).map((line) => (
          <button
            key={line}
            type="button"
            onClick={() => setText(value.trim() ? `${value.trimEnd()}\n${line}` : line)}
          >
            {line}
          </button>
        ))}
      </div>
      <div className="b-act">
        <Btn look="primary" type="submit" disabled={text === null || text.trim() === saved}>
          Save instructions
        </Btn>
      </div>
      <p className="b-note">
        To change one agent only, edit it under <Link to="/agents">Agents</Link>. For things that
        must never happen, use <Link to="/settings?section=guardrails">Guardrails</Link>.
      </p>
    </form>
  );
}
