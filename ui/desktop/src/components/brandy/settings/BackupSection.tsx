import { useState } from 'react';
import { acpPauseSchedule } from '../../../acp/schedules';
import { errorMessage } from '../../../utils/conversionUtils';
import { listAgents } from '../agents';
import { Btn, Confirm, Problem, Sheet } from '../ui';
import { createAutomation } from '../workflows/automations';
import { getWorkflow, putAutomation, rereadStores } from '../workflows/store';
import type { Automation } from '../workflows/types';
import { EraseSheet } from './EraseSheet';
import { Row, Rows } from './rows';

/**
 * Sets automations up again, switched off. The computer they came from may still run them,
 * and nothing should start by itself right after a restore.
 */
async function bringBack(automations: Automation[]): Promise<number> {
  const agents = await listAgents();
  let count = 0;
  for (const saved of automations) {
    const workflow = saved.workflowId ? await getWorkflow(saved.workflowId) : undefined;
    if (saved.workflowId && !workflow) continue;
    try {
      const automation = await createAutomation(
        {
          name: saved.name,
          trigger: saved.trigger,
          cron: saved.cron,
          readOnly: saved.readOnly,
          values: saved.inputs,
          workflow,
          task: saved.task,
          agent: agents.find((agent) => agent.name === saved.agent),
        },
        agents,
        saved
      );
      if (saved.trigger === 'app-open') await putAutomation({ ...automation, off: true });
      else await acpPauseSchedule(automation.id);
      count += 1;
    } catch (error) {
      console.error(`[Brandy] Could not restore the automation ${saved.name}:`, error);
    }
  }
  return count;
}

type Restored = { files: number; automations: number; missing: number };

export function BackupSection() {
  const [saved, setSaved] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Restored | null>(null);
  const [error, setError] = useState('');
  const [erasing, setErasing] = useState<'data' | 'app' | null>(null);

  const save = async () => {
    setError('');
    try {
      setSaved((await window.electron.brandy.backup.save()) ?? '');
    } catch (e) {
      setError(`The backup was not saved. ${errorMessage(e)}`);
    }
  };
  const restore = async () => {
    setAsking(false);
    setBusy(true);
    setError('');
    try {
      const result = await window.electron.brandy.backup.restore();
      if (!result) return;
      await rereadStores();
      const automations = result.automations as Automation[];
      const back = await bringBack(automations);
      setDone({
        files: result.restored,
        automations: back,
        missing: automations.length - back,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {error && <Problem>{error}</Problem>}
      <Rows title="Backup">
        <Row
          title="Save a backup"
          help="One file with your brands, instructions, guardrails, workflows, schedules, agents and skills. Keys and sign-ins are never in it."
        >
          <Btn icon="download" onClick={() => void save()}>
            Save a backup
          </Btn>
        </Row>
        <Row
          title="Restore from a backup"
          help="On a new computer, or to go back. What is in the file replaces what is here."
        >
          <Btn disabled={busy} onClick={() => setAsking(true)}>
            {busy ? 'Restoring…' : 'Restore'}
          </Btn>
        </Row>
      </Rows>
      {saved && (
        <p className="b-note" role="status">
          Saved as {saved}.{' '}
          <button
            type="button"
            className="b-link"
            onClick={() =>
              void window.electron.openDirectoryInExplorer(saved.replace(/[\\/][^\\/]*$/, ''))
            }
          >
            Open its folder
          </button>
        </p>
      )}
      <Rows title="Delete">
        <Row
          title="Delete my data"
          help="Pick what goes: memory, brands, chats, keys, downloaded models and more."
        >
          <Btn onClick={() => setErasing('data')}>Choose what goes</Btn>
        </Row>
        <Row
          title="Uninstall Brandy Agents"
          help="Takes the app off this computer. Your data stays or goes, as you like."
        >
          <Btn onClick={() => setErasing('app')}>Uninstall</Btn>
        </Row>
      </Rows>
      {erasing && <EraseSheet uninstall={erasing === 'app'} onClose={() => setErasing(null)} />}
      {asking && (
        <Confirm
          title="Restore from a backup?"
          text="Your brands, instructions and workflows here are replaced by the ones in the file. Save a backup first if you may want them back."
          action="Choose the file"
          dismiss="Cancel"
          onConfirm={() => void restore()}
          onClose={() => setAsking(false)}
        />
      )}
      {done && (
        <Sheet label="Your work is back" onClose={() => window.electron.reloadApp()}>
          <h2 className="b-h2">Your work is back</h2>
          <p className="b-sheet-p">
            {done.automations > 0 &&
              `${done.automations} ${done.automations === 1 ? 'schedule is' : 'schedules are'} back and switched off, so nothing runs twice. Switch on the ones you want. `}
            {done.missing > 0 &&
              `${done.missing} could not be set up, because the workflow is not in the file. `}
            Connect your AI service and tools again, because keys are not in a backup.
          </p>
          <div className="b-act b-end">
            <Btn look="primary" data-first onClick={() => window.electron.reloadApp()}>
              Continue
            </Btn>
          </div>
        </Sheet>
      )}
    </>
  );
}
