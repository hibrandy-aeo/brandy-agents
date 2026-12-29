import { useCallback, useEffect, useState } from 'react';
import type { GuardLogEntry, Guardrails, RuleChoice, RuleKind } from '../../brandy/api';
import { toastError } from '../../toasts';
import { errorMessage } from '../../utils/conversionUtils';
import { toolTitle } from './AskHost';
import { sourceName } from './tools/sourceName';
import { Choice, Field, Icon, Page, Problem, Toggle } from './ui';
import { saveGuardrails, useGuardrails } from './workflows/store';
import { timeAgo } from './workflows/text';
import { useKept } from './kept';

const ACTIONS: { kind: RuleKind; name: string; words: string }[] = [
  {
    kind: 'send',
    name: 'Send messages',
    words: 'Emails, chats and replies from your connected tools.',
  },
  {
    kind: 'publish',
    name: 'Publish or change things online',
    words: 'Posts, pages and records in your connected tools.',
  },
  { kind: 'spend', name: 'Spend money', words: 'Ad budgets, orders, plans and payments.' },
  { kind: 'delete', name: 'Delete things', words: 'Files here, and anything in your tools.' },
  {
    kind: 'system',
    name: 'Change this computer',
    words: 'Installing programs, stopping them, settings, and commands that hide what they do.',
  },
  {
    kind: 'outside',
    name: 'Use files outside the brand folder',
    words: 'Opening, saving or moving them. Inside the folder they always may.',
  },
  {
    kind: 'command',
    name: 'Run commands on this computer',
    words:
      'Agents use them to work with files and data. A chat that asks every time asks here too.',
  },
];

const CHOICES: { value: RuleChoice; label: string }[] = [
  { value: 'allow', label: 'Let them' },
  { value: 'ask', label: 'Ask me' },
  { value: 'never', label: 'Never' },
];

/** Words or sites, one entry each. Enter, a comma or leaving the field adds what was typed. */
function WordList({
  label,
  help,
  placeholder,
  items,
  onChange,
}: {
  label: string;
  help: string;
  placeholder: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  const [text, setText] = useState('');
  const add = (value: string) => {
    const fresh = value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && !items.some((i) => i.toLowerCase() === item.toLowerCase()));
    if (fresh.length > 0) onChange([...items, ...fresh]);
    setText('');
  };
  return (
    <div>
      <Field label={label} help={help}>
        <input
          className="b-input"
          value={text}
          placeholder={placeholder}
          onChange={(e) =>
            e.target.value.endsWith(',') ? add(e.target.value) : setText(e.target.value)
          }
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add(text);
          }}
          onBlur={() => text.trim() && add(text)}
        />
      </Field>
      {items.length > 0 && (
        <ul className="b-words">
          {items.map((item) => (
            <li key={item}>
              {item}
              <button
                type="button"
                aria-label={`Remove ${item}`}
                onClick={() => onChange(items.filter((i) => i !== item))}
              >
                <Icon name="x" className="b-s" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const outcome = (entry: GuardLogEntry) => {
  if (entry.decision === 'allow') return entry.asked ? 'You allowed it' : 'Allowed';
  return entry.asked ? 'You stopped it' : 'Stopped';
};

function History() {
  const [log, setLog] = useKept<GuardLogEntry[] | null>('guard log', null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    window.electron.brandy.rules
      .log()
      .then((entries) => setLog([...entries].reverse().slice(0, 30)))
      .catch((e) => setError(errorMessage(e, 'Could not read the history.')));
  }, [setLog]);
  useEffect(() => {
    load();
    return window.electron.brandy.rules.onAsks(load);
  }, [load]);

  if (error) return <Problem onRetry={load}>{error}</Problem>;
  if (!log) return null;
  if (log.length === 0) {
    return (
      <p className="b-note">
        Nothing yet. Every time a rule stops an agent or asks you, it is listed here.
      </p>
    );
  }
  return (
    <ul className="b-loglist">
      {log.map((entry, index) => (
        <li key={`${entry.at}-${index}`}>
          <b>{outcome(entry)}</b>
          <span>
            {[entry.source && sourceName(entry.source), toolTitle(entry.tool)]
              .filter(Boolean)
              .join(', ')}
            {entry.decision === 'deny' && !entry.asked && entry.reason && (
              <small>{entry.reason}</small>
            )}
          </span>
          <time dateTime={entry.at}>{timeAgo(entry.at)}</time>
        </li>
      ))}
    </ul>
  );
}

export default function GuardrailsView() {
  const rules = useGuardrails();
  const [notes, setNotes] = useState<string | null>(null);
  const [enforced, setEnforced] = useKept('rules are enforced', true);

  useEffect(() => {
    void window.electron.brandy.rules.enforced().then(setEnforced);
  }, [setEnforced]);

  const change = (patch: Partial<Guardrails>) =>
    saveGuardrails({ ...rules, ...patch }).catch((e) =>
      toastError({ title: 'Could not save this rule', msg: errorMessage(e, 'Try again.') })
    );

  return (
    <Page
      title="Guardrails"
      description="What agents may do without you. The app checks these before every action, also when a schedule runs."
      actions={
        <label className="b-master">
          {rules.on ? 'On' : 'Off'}
          <Toggle label="Guardrails" on={rules.on} onChange={(on) => void change({ on })} />
        </label>
      }
      className="b-narrow"
    >
      {!enforced && (
        <Problem>
          The check could not start on this computer, so agents only read these rules. Restart the
          app to try again.
        </Problem>
      )}
      <div className={rules.on ? undefined : 'b-dimmed'} inert={!rules.on}>
        <ul className="b-setrows">
          {ACTIONS.map(({ kind, name, words }) => (
            <li key={kind}>
              <div>
                <b>{name}</b>
                <p>{words}</p>
              </div>
              <Choice
                label={name}
                value={rules.actions[kind]}
                options={CHOICES}
                onChange={(choice) =>
                  void change({ actions: { ...rules.actions, [kind]: choice } })
                }
              />
            </li>
          ))}
          <li>
            <div>
              <b>Limit messages per day</b>
              <p>After that, agents save drafts. Leave it empty for no limit.</p>
            </div>
            <input
              className="b-input b-num"
              type="number"
              min={0}
              max={10000}
              aria-label="Messages per day"
              placeholder="No limit"
              value={rules.sendLimit || ''}
              onChange={(e) =>
                void change({ sendLimit: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
              }
            />
          </li>
          <li>
            <div>
              <b>Keep passwords and card numbers here</b>
              <p>Stops agents from handing them to a connected tool.</p>
            </div>
            <Toggle
              label="Keep passwords and card numbers here"
              on={rules.blockSecrets}
              onChange={(blockSecrets) => void change({ blockSecrets })}
            />
          </li>
        </ul>

        <div className="b-form">
          <WordList
            label="Words to never use"
            help="Checked in every file they write and every message they send."
            placeholder="guaranteed, best in the world"
            items={rules.bannedWords}
            onChange={(bannedWords) => void change({ bannedWords })}
          />
          <WordList
            label="Websites to stay away from"
            help="Includes everything under that address."
            placeholder="competitor.com"
            items={rules.blockedSites}
            onChange={(blockedSites) => void change({ blockedSites })}
          />
          <Field
            label="Rules in your own words"
            help="Every agent reads these before it starts. The app can’t check free text, so use the rules above for anything that must never happen."
          >
            <textarea
              className="b-input b-area"
              rows={5}
              value={notes ?? rules.notes}
              placeholder={
                'Never promise results.\nAsk me before you mention a customer by name.\nDo not write about competitors in a negative way.'
              }
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => {
                if (notes !== null && notes !== rules.notes) void change({ notes });
              }}
            />
          </Field>
        </div>
      </div>

      <h2 className="b-h2 b-gap">What the rules did</h2>
      <History />
    </Page>
  );
}
