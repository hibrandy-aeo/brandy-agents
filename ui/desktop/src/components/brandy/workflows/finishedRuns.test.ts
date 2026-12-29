import type { ScheduledJobDto, SessionInfo } from '@aaif/goose-acp-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acpExportSession, acpRenameSession } from '../../../acp/sessions';
import { settleLostRun, settleRun } from './finishedRuns';
import { noteAutomation } from './store';
import type { Automation } from './types';

vi.mock('../../../acp/sessions', () => ({
  acpExportSession: vi.fn(),
  acpRenameSession: vi.fn(async () => undefined),
}));
vi.mock('./store', () => ({ noteAutomation: vi.fn(async () => undefined) }));

const automation = { id: 'report', name: 'Monday report', brandId: 'tea' } as Automation;
const session = { sessionId: 's1', updatedAt: '2026-12-28T09:00:00Z' } as SessionInfo;
const REPORT = '# Report\n\nAll is well with the shop.';
const USED_UP = {
  type: 'error',
  kind: 'authentication',
  message:
    'Ran into this error: Authentication error: Status: 401 Unauthorized. Response: Used up. (Brandy Cloud: allowance_used).\n\nPlease retry if you think this is a transient or recoverable error.',
};

const finishes = (...parts: object[]) =>
  vi.mocked(acpExportSession).mockResolvedValue(
    JSON.stringify({
      name: 'Scheduled job: report',
      conversation: parts.map((part) => ({ role: 'assistant', content: [part], metadata: {} })),
    })
  );

describe('a run that finished by itself', () => {
  const saveResults = vi.fn(async () => undefined);
  const notify = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(window.electron.brandy, { files: { saveResults }, notify });
  });

  it('leaves its result in the folder', async () => {
    finishes({ type: 'text', text: REPORT });
    await settleRun(automation, session);
    expect(saveResults).toHaveBeenCalledWith(
      '2026-12-28 Monday report',
      [{ title: 'Monday report', text: REPORT }],
      'tea'
    );
    expect(noteAutomation).toHaveBeenCalledWith('report', { stopped: undefined });
    expect(notify).not.toHaveBeenCalled();
    expect(acpRenameSession).toHaveBeenCalledWith('s1', 'Monday report');
  });

  it('says that it stopped, and does not pass half the work off as a result', async () => {
    finishes({ type: 'text', text: 'I start with the shop page.' }, USED_UP);
    await settleRun(automation, session);
    expect(saveResults).not.toHaveBeenCalled();
    expect(noteAutomation).toHaveBeenCalledWith('report', {
      stopped: { sessionId: 's1', kind: 'cloudUsedUp' },
    });
    expect(notify).toHaveBeenCalledWith({
      kind: 'schedules',
      title: 'Monday report stopped',
      body: 'Your Brandy Cloud plan is used up for now.',
      route: '/pair?resumeSessionId=s1',
    });
  });

  it('counts as finished when the engine got over the trouble', async () => {
    finishes(USED_UP, { type: 'text', text: REPORT });
    await settleRun(automation, session);
    expect(saveResults).toHaveBeenCalledOnce();
    expect(noteAutomation).toHaveBeenCalledWith('report', { stopped: undefined });
  });

  it('is settled once', async () => {
    vi.mocked(acpExportSession).mockResolvedValue(JSON.stringify({ name: 'Monday report' }));
    await settleRun(automation, session);
    expect(noteAutomation).not.toHaveBeenCalled();
    expect(acpRenameSession).not.toHaveBeenCalled();
  });
});

describe('a run whose model never started', () => {
  const notify = vi.fn(async () => undefined);
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const job = (lastRun: string, currentlyRunning = false) =>
    ({ id: 'report', lastRun, currentlyRunning }) as ScheduledJobDto;
  const chat = (updatedAt: string) => ({ sessionId: 's1', updatedAt }) as SessionInfo;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(window.electron.brandy, { notify });
  });

  it('is told once, although the engine made no chat for it', async () => {
    const lastRun = ago(1);
    await settleLostRun(automation, job(lastRun), [chat(ago(60))]);
    expect(noteAutomation).toHaveBeenCalledWith('report', {
      stopped: { kind: 'noStart' },
      neverStarted: lastRun,
    });
    expect(notify).toHaveBeenCalledOnce();
    await settleLostRun({ ...automation, neverStarted: lastRun }, job(lastRun), []);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('is not mistaken for one that works, has worked, or was long ago', async () => {
    await settleLostRun(automation, job(ago(1), true), []);
    await settleLostRun(automation, job(ago(30)), []);
    const lastRun = ago(2);
    await settleLostRun(automation, job(lastRun), [chat(ago(1))]);
    await settleLostRun(automation, job(lastRun), []);
    expect(notify).not.toHaveBeenCalled();
  });
});
