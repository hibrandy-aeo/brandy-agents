import { useEffect, useState } from 'react';
import { getDiagnosticsReport } from '../../../acp/diagnostics';
import { acpExportSession } from '../../../acp/sessions';
import { errorMessage } from '../../../utils/conversionUtils';
import { Btn, Choice, Problem, Sheet } from '../ui';

type Kind = 'job' | 'requests';

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

async function load(sessionId: string, kind: Kind): Promise<unknown> {
  if (kind === 'job') return parsed(await acpExportSession(sessionId));
  const report = await getDiagnosticsReport(sessionId, 'full');
  return report.logs.llm.map(({ path, truncated, content }) => ({
    path,
    truncated,
    entries: content.split('\n').filter(Boolean).map(parsed),
  }));
}

function Node({ name, value, depth }: { name?: string; value: unknown; depth: number }) {
  if (typeof value !== 'object' || value === null) {
    return (
      <p>
        {name !== undefined && <b>{name}: </b>}
        {typeof value === 'string' ? value : String(value)}
      </p>
    );
  }
  const entries = Object.entries(value);
  return (
    <details open={depth < 2}>
      <summary>
        <b>{name ?? 'All'}</b> <span className="b-dim">{entries.length}</span>
      </summary>
      {entries.map(([key, child]) => (
        <Node key={key} name={key} value={child} depth={depth + 1} />
      ))}
    </details>
  );
}

/** The raw record of a job, for support and for people who like to look inside. */
export function TechnicalDetails({
  sessionId,
  onClose,
}: {
  sessionId: string;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>('job');
  const [value, setValue] = useState<unknown>(undefined);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let stale = false;
    setValue(undefined);
    setError('');
    setCopied(false);
    load(sessionId, kind).then(
      (result) => !stale && setValue(result),
      (e) => !stale && setError(errorMessage(e, 'Could not read the details.'))
    );
    return () => {
      stale = true;
    };
  }, [sessionId, kind]);

  return (
    <Sheet label="Technical details" size="wide" onClose={onClose}>
      <h2 className="b-h2">Technical details</h2>
      <div className="b-act">
        <Choice
          label="What to show"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'job', label: 'The whole chat' },
            { value: 'requests', label: 'Requests to the model' },
          ]}
        />
      </div>
      {error && <Problem>{error}</Problem>}
      <div className="b-raw">
        {value === undefined
          ? !error && <i className="b-run-dots" role="status" aria-label="Reading" />
          : !error && <Node value={value} depth={0} />}
      </div>
      <div className="b-act b-end">
        <Btn
          icon={copied ? 'check' : 'copy'}
          disabled={value === undefined}
          onClick={() =>
            void navigator.clipboard
              .writeText(JSON.stringify(value, null, 2))
              .then(() => setCopied(true))
          }
        >
          {copied ? 'Copied' : 'Copy all'}
        </Btn>
        <Btn onClick={onClose}>Close</Btn>
      </div>
    </Sheet>
  );
}
