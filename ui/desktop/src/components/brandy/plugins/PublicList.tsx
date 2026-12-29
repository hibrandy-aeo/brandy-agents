import { useEffect, useState } from 'react';
import type { RegistryEntry } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { fromEntry, type Connectable } from '../tools/connect';
import { Problem } from '../ui';
import { Tiles } from './PluginsView';

export function PublicList({
  query,
  onPick,
}: {
  query: string;
  onPick: (item: Connectable) => void;
}) {
  const [results, setResults] = useState<RegistryEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setResults(null);
    setError('');
  }, [query]);

  const search = async () => {
    setBusy(true);
    setError('');
    try {
      setResults(await window.electron.brandy.searchRegistry(query));
    } catch (e) {
      setError(errorMessage(e, 'The public list did not answer. Try again in a minute.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="b-shelved">
      <div className="b-shelf-h">
        <h2 className="b-h2">More from the public list</h2>
      </div>
      {error && <Problem onRetry={() => void search()}>{error}</Problem>}
      {!results ? (
        <p className="b-dim">
          Thousands more connectors are in the public MCP registry.{' '}
          <button type="button" className="b-link" disabled={busy} onClick={() => void search()}>
            {busy ? 'Searching…' : `Search it for “${query}”`}
          </button>
        </p>
      ) : results.length === 0 ? (
        <p className="b-dim">The public list has nothing for “{query}”.</p>
      ) : (
        <>
          <p className="b-dim">Anyone can publish here. Check who made it before you connect it.</p>
          <Tiles
            tiles={results.map((entry) => ({
              key: entry.id,
              name: entry.title,
              words: entry.description,
              by: `By ${entry.publisher}`,
              open: () => onPick(fromEntry(entry)),
              add: () => onPick(fromEntry(entry)),
            }))}
          />
        </>
      )}
    </section>
  );
}
