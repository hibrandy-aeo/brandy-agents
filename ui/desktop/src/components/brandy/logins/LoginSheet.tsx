import { useState } from 'react';
import type { SavedLogin } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { needAccount } from '../account/account';
import { Btn, Field, Problem, Sheet } from '../ui';

const logins = window.electron.brandy.logins;

export const hostOf = (site: string) => site.replace(/^\w+:\/\/(www\.)?/, '');

export function LoginSheet({
  login,
  forSite = '',
  onSaved,
  onClose,
}: {
  login: SavedLogin | null;
  forSite?: string;
  onSaved: (list: SavedLogin[]) => void;
  onClose: () => void;
}) {
  const [site, setSite] = useState(login?.site ?? forSite);
  const [name, setName] = useState(login?.name ?? '');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setProblem('');
    setBusy(true);
    try {
      if (!(await needAccount('Saved logins are private.'))) return;
      onSaved(await logins.save({ id: login?.id, site, name, password }));
      onClose();
    } catch (e) {
      setProblem(errorMessage(e, 'This login was not saved. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const label = login ? 'Change login' : 'Add login';
  return (
    <Sheet label={label} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 className="b-h2">{label}</h2>
        <div className="b-form">
          <Field label="Website">
            <input
              className="b-input"
              data-first={forSite ? undefined : ''}
              spellCheck={false}
              value={site}
              placeholder="example.com"
              onChange={(e) => setSite(e.target.value)}
            />
          </Field>
          <Field label="User name or email">
            <input
              className="b-input"
              data-first={forSite ? '' : undefined}
              autoComplete="off"
              spellCheck={false}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field
            label="Password"
            help={login ? 'Leave it empty to keep the one you have.' : undefined}
          >
            <input
              className="b-input"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        </div>
        {problem && <Problem>{problem}</Problem>}
        <p className="b-note">Encrypted for your Windows account. Agents never see it.</p>
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            look="primary"
            type="submit"
            disabled={busy || !site.trim() || !name.trim() || !(login || password)}
          >
            Save login
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
