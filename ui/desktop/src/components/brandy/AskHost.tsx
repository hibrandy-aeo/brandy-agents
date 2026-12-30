import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Ask, AskKind } from '../../brandy/api';
import { answerAsk, useAsks } from './asks';
import { sourceName } from './tools/sourceName';
import { Btn, Icon } from './ui';

const spaced = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
export const toolTitle = (name: string) => spaced(name).replace(/^./, (c) => c.toUpperCase());

const LOCAL_TOOLS = new Set([
  '',
  'developer',
  'marketing',
  'summon',
  'apps',
  'memory',
  'threads',
  'buddy',
]);
const place = ({ source }: Pick<Ask, 'source'>) =>
  LOCAL_TOOLS.has(source) ? '' : sourceName(source);

const OUTSIDE: Record<string, string> = {
  read_image: 'look at a picture outside your folder',
  write: 'save a file outside your folder',
  edit: 'change a file outside your folder',
};

const WANTS: Record<AskKind, (where: string, tool: string) => string> = {
  send: (where) => `send a message${where && ` with ${where}`}`,
  publish: (where) => (where ? `publish or change something in ${where}` : 'publish something'),
  spend: (where) => `spend money${where && ` in ${where}`}`,
  delete: (where, tool) =>
    tool === 'delete_schedule'
      ? 'delete something from the schedule'
      : `delete something${where && ` in ${where}`}`,
  system: () => 'change something on this computer',
  outside: (_where, tool) => OUTSIDE[tool] ?? 'use files outside your folder',
  command: () => 'run a command on this computer',
  site: () => 'work on a new site',
  login: () => 'sign in with a saved login',
};

/** What counts from then on, and not only for this step. */
const YES: Partial<Record<AskKind, string>> = {
  site: 'Allow this site',
  login: 'Allow this login',
};

export const askTitle = (ask: Pick<Ask, 'kind' | 'source' | 'tool'>) =>
  `An agent wants to ${WANTS[ask.kind](place(ask), ask.tool)}`;

const MAX_LINE = 280;

/** The parts of a tool call worth reading before saying yes, in the order they were given. */
export function askLines(input: Record<string, unknown>): { label: string; text: string }[] {
  return Object.entries(input)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => ({
      label: toolTitle(key),
      text: typeof value === 'string' ? value : JSON.stringify(value),
    }));
}

const short = (text: string) => (text.length > MAX_LINE ? `${text.slice(0, MAX_LINE)}…` : text);

const minutesLeft = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 60000));

/** The orange bar where agents ask before they act. It follows the user to every page. */
export function AskHost() {
  const asks = useAsks();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  const ask = asks[0];

  useEffect(() => {
    if (!ask) return;
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, [ask]);

  useEffect(() => setOpen(false), [ask?.id]);

  if (!ask) return null;

  const lines = askLines(ask.input);
  // What it does and with which text. After a command come only settings.
  const main = lines.slice(0, ask.tool === 'shell' ? 1 : 2);
  const jobOpen =
    pathname === '/pair' && new URLSearchParams(search).get('resumeSessionId') === ask.sessionId;

  return (
    <section className="b-asking" aria-label="An agent needs your answer" aria-live="polite">
      {open && (
        <dl className="b-ask-more">
          {lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.text}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="b-need">
        <p>
          <b>{askTitle(ask)}</b>
          {main.length === 0 && toolTitle(ask.tool)}
          {main.map(({ label, text }) => (
            <span key={label} className="b-ask-line">
              {label}: {short(text)}
            </span>
          ))}
          <small>
            {asks.length > 1 && `1 of ${asks.length} questions. `}
            Without an answer it is stopped in {minutesLeft(ask.until)} min.
          </small>
        </p>
        {lines.length > 0 && (
          <Btn className="b-on-need" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide details' : 'See details'}
          </Btn>
        )}
        {!jobOpen && ask.sessionId && (
          <Btn
            className="b-on-need"
            onClick={() => navigate(`/pair?resumeSessionId=${encodeURIComponent(ask.sessionId)}`)}
          >
            Open the thread
          </Btn>
        )}
        <Btn className="b-on-need" onClick={() => void answerAsk(ask, false)}>
          Don’t
        </Btn>
        <Btn look="ink" onClick={() => void answerAsk(ask, true)}>
          <Icon name="check" />
          {YES[ask.kind] ?? 'Allow once'}
        </Btn>
      </div>
    </section>
  );
}
