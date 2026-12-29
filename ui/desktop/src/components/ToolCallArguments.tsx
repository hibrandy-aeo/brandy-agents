import { useState } from 'react';
import { workOf } from './brandy/code/work';
import { WorkView } from './brandy/code/WorkView';

const LONG = 160;

/** Names of the engine's own tools that say little on their own. */
const NAMES: Record<string, string> = { prd: 'What it does', cwd: 'Folder' };

const label = (key: string) =>
  (NAMES[key] ?? key)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/^./, (first) => first.toUpperCase());

function Value({ value }: { value: unknown }) {
  const [open, setOpen] = useState(false);
  const structured = typeof value === 'object' && value !== null;
  const text = (structured ? JSON.stringify(value, null, 2) : String(value ?? '')).trim();
  if (text.length <= LONG && text.split('\n').length <= 3) return <span>{text}</span>;
  return (
    <>
      <span>
        {open ? text : `${text.split('\n').slice(0, 3).join('\n').slice(0, LONG).trim()}…`}
      </span>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Show less' : 'Show all of it'}
      </button>
    </>
  );
}

/** What an agent hands to a tool, readable for people who have to say yes to it. */
export function ToolCallArguments({
  args,
  done = false,
}: {
  args: Record<string, unknown>;
  /** It happened, so a file it wrote can be opened. */
  done?: boolean;
}) {
  const work = workOf(args);
  if (work) return <WorkView work={work} done={done} />;
  return (
    <dl className="b-args">
      {Object.entries(args).map(([key, value]) => (
        <div key={key}>
          <dt>{label(key)}</dt>
          <dd>
            <Value value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
