import type { ScheduledJobDto, SessionInfo } from '@aaif/goose-acp-client';
import { acpListScheduleSessions, acpListSchedules } from '../../../acp/schedules';
import { errorMessage } from '../../../utils/conversionUtils';
import type { StopKind } from '../job/trouble';
import { live } from '../live';
import { sameFor } from '../sameFor';
import { AUTOMATIONS_CHANGED } from './automations';
import { isNewRun, settleLostRun, settleRun } from './finishedRuns';
import { listAutomations, noteAutomation, useAutomations } from './store';
import type { Automation } from './types';

export interface AutomationRow {
  job: ScheduledJobDto;
  automation: Automation;
  /** False for a schedule made outside this app's screens, which we know less about. */
  known: boolean;
}

export interface AutomationResult {
  row: AutomationRow;
  session: SessionInfo;
  unread: boolean;
  /** Why it has no result, for the last run. */
  stopped?: StopKind;
}

interface Schedules {
  jobs: ScheduledJobDto[] | null;
  sessions: Record<string, SessionInfo[]>;
  error: string | null;
}

const REFRESH_MS = 6000;

async function settleFinished(
  jobs: ScheduledJobDto[],
  sessions: (readonly [string, SessionInfo[]])[]
): Promise<void> {
  const automations = await listAutomations();
  for (const [id, runs] of sessions) {
    const automation = automations.find((item) => item.id === id);
    const job = jobs.find((item) => item.id === id);
    if (!automation) continue;
    if (job) await settleLostRun(automation, job, runs);
    for (const run of runs.filter(isNewRun)) {
      if (job?.currentlyRunning && job.currentSessionId === run.sessionId) continue;
      await navigator.locks
        .request(`brandy-run-${run.sessionId}`, () => settleRun(automation, run))
        .catch((error) =>
          console.error(`[Brandy] ${automation.name} kept its technical name:`, error)
        );
    }
  }
}

const schedules = live<Schedules>({ jobs: null, sessions: {}, error: null }, (set) => {
  let stopped = false;
  let timer = 0;

  const check = async () => {
    window.clearTimeout(timer);
    try {
      const jobs = await acpListSchedules();
      const entries = await Promise.all(
        jobs.map(
          async (job) => [job.id, await acpListScheduleSessions(job.id, 8).catch(() => [])] as const
        )
      );
      const next = { jobs, sessions: Object.fromEntries(entries), error: null };
      if (!stopped && JSON.stringify(next) !== JSON.stringify(schedules.get())) set(next);
      await settleFinished(jobs, entries);
    } catch (e) {
      if (!stopped) {
        set({ ...schedules.get(), error: errorMessage(e, 'Could not load your schedules.') });
      }
    }
    if (!stopped) timer = window.setTimeout(() => void check(), REFRESH_MS);
  };

  const now = () => void check();
  now();
  window.addEventListener(AUTOMATIONS_CHANGED, now);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    window.removeEventListener(AUTOMATIONS_CHANGED, now);
  };
});

export const reloadAutomations = () => window.dispatchEvent(new Event(AUTOMATIONS_CHANGED));

const REMEMBERED = 40;

export function markRead({ row, session }: AutomationResult): void {
  if (!row.known) return;
  const seen = [session.sessionId, ...(row.automation.seen ?? [])].slice(0, REMEMBERED);
  void noteAutomation(row.automation.id, { seen });
}

export const isOn = ({ job, automation }: AutomationRow): boolean =>
  automation.trigger === 'app-open' ? !automation.off : !job.paused;

/** The time at the end of an id, which keeps two schedules of one name apart. */
const MADE_AT = /-(?=[a-z]*\d)[a-z0-9]{8}$/;

export const nameless = (job: Pick<ScheduledJobDto, 'id' | 'cron'>): Automation => ({
  id: job.id,
  name: job.id
    .replace(MADE_AT, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase()),
  trigger: 'schedule',
  cron: job.cron,
  readOnly: false,
  inputs: {},
  createdAt: '',
});

const rowsOf = sameFor(
  (jobs: ScheduledJobDto[] | null, automations: Automation[]): AutomationRow[] | null =>
    jobs &&
    jobs.map((job) => {
      const automation = automations.find((item) => item.id === job.id);
      return { job, automation: automation ?? nameless(job), known: !!automation };
    })
);

const resultsOf = sameFor(
  (rows: AutomationRow[] | null, sessions: Schedules['sessions']): AutomationResult[] =>
    (rows ?? [])
      .flatMap((row) =>
        (sessions[row.job.id] ?? []).map((session) => ({
          row,
          session,
          stopped:
            row.automation.stopped?.sessionId === session.sessionId
              ? row.automation.stopped?.kind
              : undefined,
          unread:
            row.known &&
            !!session.updatedAt &&
            (!row.automation.seenAt || session.updatedAt > row.automation.seenAt) &&
            !row.automation.seen?.includes(session.sessionId) &&
            !(row.job.currentlyRunning && row.job.currentSessionId === session.sessionId),
        }))
      )
      .sort((a, b) => (b.session.updatedAt ?? '').localeCompare(a.session.updatedAt ?? ''))
);

export function useAutomationRows() {
  const automations = useAutomations();
  const { jobs, sessions, error } = schedules.useValue();
  const rows = rowsOf(jobs, automations);
  return { rows, results: resultsOf(rows, sessions), sessions, error };
}
