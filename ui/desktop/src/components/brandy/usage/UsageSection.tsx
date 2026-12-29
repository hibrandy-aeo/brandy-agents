import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { share } from '../job/text';
import { CHATGPT, useChatGpt, useChatGptUse } from '../models/chatgpt';
import { CLAUDE_CODE, useClaude, useClaudeGauge } from '../models/claude';
import { threadPath } from '../space/chat';
import { useArtifacts } from '../space/library';
import { StateMark } from '../threads/StateMark';
import { useEveryThread } from '../threads/useThreads';
import { Btn, Icon, Toggle } from '../ui';
import { isOn, useAutomationRows, type AutomationRow } from '../workflows/automationRows';
import { describeTrigger, turnAutomation } from '../workflows/automations';
import { usePlanUse, type PlanUse } from './limits';
import { Limit } from './UsageCard';
import { allOf, count, sum, useUsage, useUsedChats } from './usage';

const FIRST = 12;

const KINDS = [
  { kind: 'input', name: 'Input', look: 'b-u-in' },
  { kind: 'output', name: 'Output', look: 'b-u-out' },
  { kind: 'cache', name: 'Cache', look: 'b-u-cache' },
] as const;

function Limits({ plan }: { plan: PlanUse | null }) {
  if (!plan) return null;
  return (
    <div className="b-u-plan">
      <header>
        <h3>{plan.name}</h3>
        {plan.onManage && (
          <button type="button" className="b-link" onClick={plan.onManage}>
            Manage usage
            <Icon name="out" className="b-s" />
          </button>
        )}
      </header>
      {plan.limits.map((limit) => (
        <Limit key={limit.name} limit={limit} />
      ))}
      {plan.note && <p className="b-dim">{plan.note}</p>}
    </div>
  );
}

function Plans() {
  const claudeIn = useClaude()?.step === 'in';
  const chatGptIn = useChatGpt()?.step === 'in';
  const gauge = useClaudeGauge('', claudeIn ? CLAUDE_CODE : null, claudeIn);
  const use = useChatGptUse('', chatGptIn);
  const claude = usePlanUse(claudeIn ? CLAUDE_CODE : null, null, gauge, null);
  const chatGpt = usePlanUse(chatGptIn ? CHATGPT : null, null, null, use);
  if (!claude && !chatGpt) return null;
  return (
    <section>
      <h2 className="b-h2">Plan limits</h2>
      <Limits plan={claude} />
      <Limits plan={chatGpt} />
    </section>
  );
}

function Recurring({ total }: { total: number }) {
  const { rows, results } = useAutomationRows();
  const chats = useUsage()?.chats ?? [];
  if (!rows?.length) return null;
  const usedBy = (row: AutomationRow) => {
    const runs = new Set(
      results.filter((one) => one.row.job.id === row.job.id).map((one) => one.session.sessionId)
    );
    return allOf(sum(chats.filter(({ id, schedule }) => schedule === row.job.id || runs.has(id))));
  };
  const turn = (row: AutomationRow, on: boolean) =>
    void turnAutomation(row.automation, on).catch((e) =>
      toastError({
        title: `${row.automation.name} was not changed`,
        msg: errorMessage(e, 'Try again.'),
      })
    );
  return (
    <section>
      <table className="b-u-table">
        <thead>
          <tr>
            <th scope="col">Schedules</th>
            <th scope="col">Runs</th>
            <th scope="col">Tokens</th>
            <th scope="col">Share</th>
            <th scope="col" aria-label="On" />
          </tr>
        </thead>
        <tbody>
          {rows
            .map((row) => ({ row, used: usedBy(row) }))
            .sort((a, b) => b.used - a.used)
            .map(({ row, used }) => (
              <tr key={row.job.id}>
                <td>{row.automation.name}</td>
                <td>{describeTrigger(row.automation)}</td>
                <td>{count(used)}</td>
                <td>{share(used, total || 1)}</td>
                <td>
                  <Toggle
                    label={row.automation.name}
                    on={isOn(row)}
                    onChange={(on) => turn(row, on)}
                  />
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  );
}

function Threads({ total }: { total: number }) {
  const navigate = useNavigate();
  const used = useUsedChats();
  const [all, setAll] = useState(false);
  if (used.length === 0) return null;
  return (
    <section>
      <table className="b-u-table">
        <thead>
          <tr>
            <th scope="col">Threads</th>
            <th scope="col">Made</th>
            <th scope="col">Tokens</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody>
          {(all ? used : used.slice(0, FIRST)).map(({ id, title, state, thread, used, made }) => (
            <tr key={id}>
              <td>
                <button
                  type="button"
                  onClick={() => void navigate(thread ? threadPath(id) : '/', { replace: true })}
                >
                  {state ? <StateMark state={state} /> : <Icon name="chat" />}
                  <span>{title}</span>
                </button>
              </td>
              <td>{made}</td>
              <td>{count(used)}</td>
              <td>{share(used, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {used.length > FIRST && !all && (
        <Btn look="plain" onClick={() => setAll(true)}>
          Show all {used.length}
        </Btn>
      )}
    </section>
  );
}

/** What the agents used and made, in numbers that the engine and the services counted themselves. */
export function UsageSection() {
  const report = useUsage();
  const { threads } = useEveryThread();
  const artifacts = useArtifacts();
  if (!report) return <i className="b-run-dots" role="status" aria-label="Adding it up" />;

  const { chats, since } = report;
  const tokens = sum(chats);
  const total = allOf(tokens);
  const code = chats.reduce(
    (all, { code: { added, removed } }) => ({
      added: all.added + added,
      removed: all.removed + removed,
    }),
    { added: 0, removed: 0 }
  );
  const done = threads.filter(({ group }) => !['working', 'waiting'].includes(group)).length;
  const files =
    new Set(chats.flatMap(({ files }) => files)).size +
    artifacts.reduce((all, artifact) => all + artifact.files.length, 0);

  return (
    <div className="b-u-page">
      <dl className="b-u-stats">
        <div>
          <dd>{count(done)}</dd>
          <dt>Threads done</dt>
        </div>
        <div>
          <dd>
            +{count(code.added)} <span>−{count(code.removed)}</span>
          </dd>
          <dt>Lines of code</dt>
        </div>
        <div>
          <dd>{count(artifacts.length)}</dd>
          <dt>Results</dt>
        </div>
        <div>
          <dd>{count(files)}</dd>
          <dt>Files</dt>
        </div>
      </dl>
      <section>
        <header>
          <h2 className="b-h2">Tokens</h2>
          <b>{count(total)}</b>
        </header>
        <div className="b-meter" aria-hidden="true">
          {KINDS.map(({ kind, look }) => (
            <i
              key={kind}
              className={look}
              style={{ width: `${(tokens[kind] / (total || 1)) * 100}%` }}
            />
          ))}
        </div>
        <ul className="b-u-key">
          {KINDS.map(({ kind, name, look }) => (
            <li key={kind}>
              <i className={look} />
              {name} <span>{count(tokens[kind])}</span>
            </li>
          ))}
        </ul>
        <p className="b-dim">
          Cache is text the model had seen before. Services count it for much less.
          {since &&
            ` Counted since ${new Date(since).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}, without chats you deleted.`}
        </p>
      </section>
      <Plans />
      <Recurring total={total} />
      <Threads total={total} />
    </div>
  );
}
