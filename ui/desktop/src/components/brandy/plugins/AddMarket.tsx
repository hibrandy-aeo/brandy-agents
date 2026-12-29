import { useState } from 'react';
import type { Market } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { needAccount } from '../account/account';
import { Btn, Field, Problem, Sheet } from '../ui';

const KNOWN = ['anthropics/skills', 'coreyhaines31/marketingskills'];

export function AddMarket({
  markets,
  onAdded,
  onClose,
}: {
  markets: Market[];
  onAdded: () => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const more = KNOWN.filter((known) => !markets.some((market) => market.source === known));

  const add = async () => {
    if (!(await needAccount('A marketplace brings plugins from other people.'))) return;
    setBusy(true);
    setProblem('');
    try {
      await window.electron.brandy.plugins.addMarket(source.trim());
      onAdded();
    } catch (e) {
      setProblem(errorMessage(e, 'This marketplace could not be read. Check the address.'));
      setBusy(false);
    }
  };

  return (
    <Sheet label="Add marketplace" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <h2 className="b-h2">Add marketplace</h2>
        <p className="b-sheet-p">
          A marketplace is a list of plugins that a company or a person keeps on GitHub. Its plugins
          show up on this page, and nothing is added until you choose it.
        </p>
        <Field label="GitHub address">
          <input
            className="b-input"
            data-first
            spellCheck={false}
            value={source}
            placeholder="github.com/name/marketplace"
            onChange={(e) => setSource(e.target.value)}
          />
        </Field>
        {more.length > 0 && (
          <div className="b-links">
            <span className="b-dim">Suggested</span>
            {more.map((known) => (
              <button key={known} type="button" onClick={() => setSource(known)}>
                {known}
              </button>
            ))}
          </div>
        )}
        {problem && <Problem>{problem}</Problem>}
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn look="primary" type="submit" disabled={!source.trim() || busy}>
            {busy ? 'Reading the list…' : 'Add marketplace'}
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
