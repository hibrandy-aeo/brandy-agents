import { useState } from 'react';
import { useNavigate } from 'react-router';
import { acpKillRunningJob } from '../../../acp/schedules';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { cn } from '../../../utils';
import { dayAndTime } from '../days';
import { WHAT_WENT_WRONG } from '../job/trouble';
import { MoreMenu, type MenuItem } from '../menu';
import { Btn, Confirm, Face, Problem, Sheet, Toggle } from '../ui';
import { AutomationDialog } from '../workflows/AutomationDialog';
import {
  isOn,
  markRead,
  reloadAutomations,
  useAutomationRows,
  type AutomationResult,
  type AutomationRow,
} from '../workflows/automationRows';
import {
  deleteAutomation,
  describeCron,
  describeTrigger,
  runAutomationNow,
  turnAutomation,
} from '../workflows/automations';
import { useWorkflows } from '../workflows/store';
import { timeAgo } from '../workflows/text';
import type { Automation, Workflow } from '../workflows/types';
import { clock, nextDays, upcoming, weekday } from '../workflows/week';
import { useScheduleWish } from './ask';
import { threadPath } from './chat';
import { useHere } from './here';

const STARTERS = 4;
const NEXT = 4;

function useFace() {
  const workflows = useWorkflows();
  return (automation: Automation) =>
    automation.agent ??
    workflows.find((item) => item.id === automation.workflowId)?.steps[0]?.agent ??
    '';
}

function dayName(at: Date): string {
  const [today, tomorrow] = nextDays(2).map((day) => day.toDateString());
  if (at.toDateString() === today) return 'Today';
  return at.toDateString() === tomorrow ? 'Tomorrow' : weekday(at);
}

function ComingUp({
  rows,
  onOpen,
}: {
  rows: AutomationRow[];
  onOpen: (row: AutomationRow) => void;
}) {
  const face = useFace();
  const runs = upcoming(rows).slice(0, NEXT);
  if (runs.length === 0) return null;
  return (
    <section>
      <h3 className="b-small-h">Coming up</h3>
      <ul className="b-soonrows">
        {runs.map(({ row, at }) => (
          <li key={`${row.job.id} ${at.getTime()}`}>
            <button type="button" onClick={() => onOpen(row)}>
              <time dateTime={at.toISOString()}>
                {dayName(at)}
                <b>{clock(at)}</b>
              </time>
              <Face agent={face(row.automation)} className="b-xs" />
              <span>{row.automation.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Results({
  row,
  results,
  onRead,
  onClose,
}: {
  row: AutomationRow;
  results: AutomationResult[];
  onRead: (result: AutomationResult) => void;
  onClose: () => void;
}) {
  return (
    <Sheet label={`Results of ${row.automation.name}`} onClose={onClose}>
      <h2 className="b-h2">{row.automation.name}</h2>
      <ul className="b-hits b-tall b-flat">
        {results.map((result) => (
          <li key={result.session.sessionId}>
            <button type="button" onClick={() => onRead(result)}>
              <span>
                <b>{dayAndTime(result.session.updatedAt)}</b>
              </span>
              {result.unread && <small className="b-unread">Not read yet</small>}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function Starters({ onPick }: { onPick: (workflow: Workflow) => void }) {
  const workflows = useWorkflows()
    .filter((workflow) => workflow.suggestedCron)
    .slice(0, STARTERS);
  return (
    <>
      <h3 className="b-small-h">Good ones to start with</h3>
      <ul className="b-plan">
        {workflows.map((workflow) => (
          <li key={workflow.id}>
            <Face agent={workflow.steps[0].agent} className="b-sm" />
            <div>
              <b>{workflow.name}</b>
              <small>{describeCron(workflow.suggestedCron!)}</small>
            </div>
            <Btn onClick={() => onPick(workflow)}>Set it up</Btn>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What the agents do by themselves. Each result becomes a thread. */
export function ScheduledTab({ wishes = true }: { wishes?: boolean }) {
  const navigate = useNavigate();
  const { rows, results, error } = useAutomationRows();
  const face = useFace();
  const { places } = useHere();
  const [creating, setCreating] = useState<Workflow | true | null>(null);
  useScheduleWish(wishes, setCreating);
  const [changing, setChanging] = useState<AutomationRow | null>(null);
  const [reading, setReading] = useState<AutomationRow | null>(null);
  const [deleting, setDeleting] = useState<AutomationRow | null>(null);
  const [starting, setStarting] = useState<string[]>([]);

  const act = async (title: string, action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (e) {
      toastError({ title, msg: errorMessage(e, 'Try again.') });
    }
    reloadAutomations();
  };

  const read = (result: AutomationResult) => {
    markRead(result);
    navigate(threadPath(result.session.sessionId));
  };

  const runNow = async (row: AutomationRow) => {
    setStarting((list) => [...list, row.job.id]);
    window.setTimeout(reloadAutomations, 800);
    await act(`${row.automation.name} did not run`, () => runAutomationNow(row.automation));
    setStarting((list) => list.filter((id) => id !== row.job.id));
  };

  const turn = (row: AutomationRow, on: boolean) =>
    act(`${row.automation.name} was not changed`, () => turnAutomation(row.automation, on));

  const resultsOf = (row: AutomationRow) =>
    results.filter((result) => result.row.job.id === row.job.id);

  const lineOf = (row: AutomationRow) => {
    const { job, automation } = row;
    const when = describeTrigger({
      trigger: automation.trigger,
      cron: job.cron || automation.cron,
    });
    // The engine forgets the last run when the schedule is changed.
    const lastRan = job.lastRun ?? resultsOf(row)[0]?.session.updatedAt;
    const place = places.length > 1 && places.find(({ id }) => id === automation.brandId);
    return [
      isOn(row) ? when : `Paused. ${when}`,
      place && `For ${place.name}`,
      lastRan ? `Last ran ${timeAgo(lastRan)}` : 'Has not run yet',
    ]
      .filter(Boolean)
      .join('. ');
  };

  const menuOf = (row: AutomationRow, running: boolean): MenuItem[] => {
    const items: MenuItem[] = [
      running
        ? {
            icon: 'stop',
            label: 'Stop it',
            onSelect: () =>
              void act(`${row.automation.name} did not stop`, () => acpKillRunningJob(row.job.id)),
          }
        : { icon: 'play', label: 'Run it now', onSelect: () => void runNow(row) },
    ];
    if (row.known) {
      items.push({ icon: 'edit', label: 'Change it', onSelect: () => setChanging(row) });
    }
    if (resultsOf(row).length > 0) {
      items.push({ icon: 'history', label: 'Earlier results', onSelect: () => setReading(row) });
    }
    items.push({ icon: 'bin', label: 'Delete', onSelect: () => setDeleting(row) });
    return items;
  };

  return (
    <div className="b-scheduled">
      <div className="b-panel-tools">
        <h2>Scheduled</h2>
        <span className="b-grow" />
        <Btn icon="plus" onClick={() => setCreating(true)}>
          New schedule
        </Btn>
      </div>
      {error && <Problem onRetry={reloadAutomations}>{error}</Problem>}

      {rows?.length === 0 && (
        <>
          <p className="b-dim">
            Nothing runs by itself yet. Set one up here, or tell Brandy what to do and when. Each
            result becomes a thread.
          </p>
          <Starters onPick={setCreating} />
        </>
      )}

      {rows && rows.length > 0 && (
        <>
          <ComingUp rows={rows} onOpen={setChanging} />
          <h3 className="b-small-h">All schedules</h3>
          <ul className="b-plan">
            {rows.map((row) => {
              const { job, automation } = row;
              const { stopped } = automation;
              const running = job.currentlyRunning || starting.includes(job.id);
              const fresh = resultsOf(row).find((result) => result.unread);
              return (
                <li key={job.id} className={cn(!isOn(row) && 'b-off')}>
                  <Face agent={face(automation)} className="b-sm" />
                  <div>
                    <b>{automation.name}</b>
                    {running ? (
                      <small className="b-live">
                        Working on it
                        <i className="b-run-dots" aria-hidden="true" />
                      </small>
                    ) : (
                      <small>{lineOf(row)}</small>
                    )}
                    {stopped && !running && (
                      <small className="b-stopped">
                        The last run stopped. {WHAT_WENT_WRONG[stopped.kind]}
                      </small>
                    )}
                    {fresh && !running && (
                      <button type="button" className="b-link" onClick={() => read(fresh)}>
                        {fresh.stopped ? 'See why it stopped' : 'Read the new result'}
                      </button>
                    )}
                  </div>
                  <Toggle
                    label={`Run ${automation.name} by itself`}
                    on={isOn(row)}
                    onChange={(next) => void turn(row, next)}
                  />
                  <MoreMenu label={`More for ${automation.name}`} items={menuOf(row, running)} />
                </li>
              );
            })}
          </ul>
          <p className="b-note">Schedules run while the app is open.</p>
        </>
      )}

      {creating && (
        <AutomationDialog
          workflow={creating === true ? undefined : creating}
          onClose={() => setCreating(null)}
        />
      )}
      {changing && (
        <AutomationDialog automation={changing.automation} onClose={() => setChanging(null)} />
      )}
      {reading && (
        <Results
          row={reading}
          results={resultsOf(reading)}
          onRead={read}
          onClose={() => setReading(null)}
        />
      )}
      {deleting && (
        <Confirm
          title={`Delete ${deleting.automation.name}?`}
          text="It stops running. The results it already made stay in your threads."
          action="Delete schedule"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void act(`${deleting.automation.name} was not deleted`, () =>
              deleteAutomation(deleting.job.id)
            );
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}
