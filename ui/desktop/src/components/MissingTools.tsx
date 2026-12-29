import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { ExtensionLoadResult } from '../types/extensions';
import { sourceName } from './brandy/tools/sourceName';

export function MissingTools({ missing }: { missing: ExtensionLoadResult[] }) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const names = missing.map(({ name }) => sourceName(name));
  const details = missing
    .map(({ name, error }) => `${name}: ${error ?? 'no reason given'}`)
    .join('\n');

  return (
    <div>
      <b>
        {names.length === 1 ? `${names[0]} did not start` : `${names.length} tools did not start`}
      </b>
      <p>
        {names.length === 1
          ? 'This chat goes on without it.'
          : `Without them for now: ${names.join(', ')}.`}
      </p>
      <div className="b-links">
        <button type="button" onClick={() => navigate('/plugins?show=connectors')}>
          Check it under Tools
        </button>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(details).then(() => setCopied(true))}
        >
          {copied ? 'Copied' : 'Copy error details'}
        </button>
      </div>
    </div>
  );
}
