import { useNavigate } from 'react-router';
import { showTab } from '../space/panel';
import { Icon } from '../ui';
import { isOn, useAutomationRows } from '../workflows/automationRows';
import { describeTrigger } from '../workflows/automations';
import { useAutomations, useStoresReady } from '../workflows/store';
import type { ScheduledTask } from './cards';

/** What an agent put on the schedule, as it is now, with the way to change it. */
export function TaskCards({ tasks }: { tasks: ScheduledTask[] }) {
  const navigate = useNavigate();
  const ready = useStoresReady('automations');
  const automations = useAutomations();
  const { rows } = useAutomationRows();
  const open = () => {
    showTab('scheduled');
    navigate('/');
  };
  return (
    <ul className="b-linkcards" aria-label="Scheduled">
      {tasks.map(({ id, title, when, agent }) => {
        const automation = automations.find((item) => item.id === id);
        const row = rows?.find(({ job }) => job.id === id);
        const gone = ready && !automation;
        const now = row && !isOn(row) ? 'Paused' : automation && describeTrigger(automation);
        return (
          <li key={id}>
            <button type="button" disabled={gone} onClick={open}>
              <span className="b-thread-face">
                <Icon name="automations" />
              </span>
              <span className="b-thread-t">
                <b>{automation?.name ?? title}</b>
                <small>
                  {gone ? 'Deleted' : (now ?? when)}
                  <span>{(automation ? automation.agent : agent) || 'Brandy'}</span>
                </small>
              </span>
              {!gone && <Icon name="right" className="b-s" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
