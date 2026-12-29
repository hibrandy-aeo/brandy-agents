import { useState } from 'react';
import type { FoundSkill } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Problem, Sheet } from '../ui';
import { skillTitle } from './title';

const parts = (skill: FoundSkill) =>
  [
    skill.taken && 'You already have a skill with this name. Adding it replaces yours.',
    skill.programs > 0
      ? `Brings ${skill.programs === 1 ? 'a program' : `${skill.programs} programs`} that agents may run on this computer.`
      : skill.files > 0 &&
        `Brings ${skill.files === 1 ? 'one more file' : `${skill.files} more files`}.`,
  ].filter(Boolean);

/** Shows what is in the files the user chose before anything is added. */
export function UploadSkill({
  found,
  onAdded,
  onClose,
}: {
  found: FoundSkill[];
  onAdded: (names: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(
    () => new Set(found.filter((skill) => !skill.taken || found.length === 1).map(({ id }) => id))
  );
  const [when, setWhen] = useState<Record<string, string>>(() =>
    Object.fromEntries(found.map((skill) => [skill.id, skill.description]))
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const chosen = found.filter((skill) => picked.has(skill.id));
  const one = found.length === 1;

  const add = async () => {
    setBusy(true);
    setProblem('');
    try {
      const picks = chosen.map(({ id }) => ({ id, description: when[id].trim() }));
      onAdded(await window.electron.brandy.skills.add(picks));
    } catch (e) {
      setProblem(errorMessage(e, 'The skill could not be added.'));
      setBusy(false);
    }
  };

  return (
    <Sheet label="Add a skill" onClose={onClose} size="wide">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <h2 className="b-h2">
          {one ? `Add “${skillTitle(found[0].name)}”` : `${found.length} skills in what you chose`}
        </h2>
        <p className="b-sheet-p">
          Agents do what a skill says, so only add skills from people you trust.
        </p>
        <div className="b-sheet-scroll">
          <ul className="b-checks">
            {found.map((skill) => (
              <li key={skill.id}>
                {!one && (
                  <label>
                    <input
                      type="checkbox"
                      checked={picked.has(skill.id)}
                      onChange={(event) => {
                        const next = new Set(picked);
                        if (event.target.checked) next.add(skill.id);
                        else next.delete(skill.id);
                        setPicked(next);
                      }}
                    />
                    <span>
                      <b>{skillTitle(skill.name)}</b>
                      {skill.description && <small>{skill.description}</small>}
                    </span>
                  </label>
                )}
                {(one || (!skill.description && picked.has(skill.id))) && (
                  <label className="b-fieldset">
                    <span>When should agents use it?</span>
                    <textarea
                      className="b-input"
                      rows={2}
                      maxLength={600}
                      data-first={one || undefined}
                      value={when[skill.id]}
                      placeholder="Use when I ask for my Friday report."
                      onChange={(event) =>
                        setWhen({ ...when, [skill.id]: event.target.value.replace(/\n/g, ' ') })
                      }
                    />
                  </label>
                )}
                {parts(skill).map((line) => (
                  <p key={String(line)} className="b-note">
                    {line}
                  </p>
                ))}
                {one && (
                  <details className="b-fold">
                    <summary>Read the whole skill</summary>
                    <pre className="b-raw">{skill.instructions}</pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </div>
        {problem && <Problem>{problem}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            look="primary"
            type="submit"
            disabled={busy || chosen.length === 0 || chosen.some(({ id }) => !when[id].trim())}
          >
            {busy
              ? 'Adding…'
              : one
                ? found[0].taken
                  ? 'Replace my skill'
                  : 'Add skill'
                : `Add ${chosen.length} ${chosen.length === 1 ? 'skill' : 'skills'}`}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
