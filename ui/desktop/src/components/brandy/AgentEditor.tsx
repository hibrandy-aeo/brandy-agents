import { useState } from 'react';
import { errorMessage } from '../../utils/conversionUtils';
import { Btn, Confirm, Field, Problem, Sheet } from './ui';

export interface AgentDraft {
  name: string;
  description: string;
  instructions: string;
}

const STEPS =
  'You write our weekly newsletter.\n\n1. Ask what happened this week.\n2. Pick one main story and three short items.\n3. Write in a friendly voice, under 400 words.';

/** Create or edit an agent: a name, a short purpose and instructions. */
export function AgentEditor({
  initial,
  isNew = !initial?.name,
  nameLocked = false,
  onSave,
  onClose,
}: {
  initial?: AgentDraft;
  isNew?: boolean;
  nameLocked?: boolean;
  onSave: (draft: AgentDraft) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<AgentDraft>(
    initial ?? { name: '', description: '', instructions: '' }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const set = (patch: Partial<AgentDraft>) => setDraft((before) => ({ ...before, ...patch }));
  const complete = [draft.name, draft.description, draft.instructions].every((v) => v.trim());
  const title = isNew || !initial ? 'New agent' : `Edit ${initial.name}`;

  const before = initial ?? { name: '', description: '', instructions: '' };
  const changed =
    draft.name !== before.name ||
    draft.description !== before.description ||
    draft.instructions !== before.instructions;
  const close = () => {
    if (saving) return;
    if (changed) setLeaving(true);
    else onClose();
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave({
        name: draft.name.trim(),
        description: draft.description.trim(),
        instructions: draft.instructions.trim(),
      });
      onClose();
    } catch (e) {
      setError(errorMessage(e, 'Could not save it. Try again.'));
      setSaving(false);
    }
  };

  if (leaving) {
    return (
      <Confirm
        title="Leave without saving?"
        text="What you changed here is lost."
        action="Leave"
        dismiss="Keep editing"
        onConfirm={onClose}
        onClose={() => setLeaving(false)}
      />
    );
  }

  return (
    <Sheet label={title} onClose={close} size="wide">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 className="b-h2">{title}</h2>
        <p className="b-sheet-p">
          An agent is a specialist you can give jobs to, or that Brandy asks for help.
        </p>
        <div className="b-form">
          {!nameLocked && (
            <Field label="Name">
              <input
                className="b-input"
                data-first
                value={draft.name}
                maxLength={48}
                placeholder="Newsletter editor"
                onChange={(e) => set({ name: e.target.value })}
              />
            </Field>
          )}
          <Field label="When to use it">
            <textarea
              className="b-input"
              value={draft.description}
              rows={2}
              maxLength={300}
              placeholder="Plans and writes our weekly customer newsletter."
              onChange={(e) => set({ description: e.target.value.replace(/\n/g, ' ') })}
            />
          </Field>
          <Field label="How it works">
            <textarea
              className="b-input b-area"
              value={draft.instructions}
              rows={11}
              placeholder={STEPS}
              onChange={(e) => set({ instructions: e.target.value })}
            />
          </Field>
        </div>
        {error && <Problem>{error}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={close} disabled={saving}>
            Cancel
          </Btn>
          <Btn look="primary" type="submit" disabled={!complete || saving}>
            {saving ? 'Saving…' : 'Save agent'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
