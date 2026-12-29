import { useRef } from 'react';
import { cn } from '../../../utils';
import { useThreads } from '../threads/useThreads';
import type { IconName } from '../marks';
import { Icon, IconBtn } from '../ui';
import { newId, setViews, useSpace } from '../workflows/store';
import { ContextTab } from './ContextTab';
import { CustomTab } from './CustomTab';
import { useHere } from './here';
import { setPanel, usePanel, type PanelTab } from './panel';
import { PanelButtons } from './PanelButtons';
import { ScheduledTab } from './ScheduledTab';
import { ThreadsTab } from './ThreadsTab';

/** The panel beside the main chat: threads, what the agents work with, and what runs by itself. */
export function PanelTabs() {
  const { tab } = usePanel();
  const { placeId } = useHere();
  const views = useSpace().views[placeId] ?? [];
  const { threads, loading, error } = useThreads();
  const waiting = threads.filter(({ group }) => group === 'waiting').length;
  const bar = useRef<HTMLDivElement>(null);

  const tabs: { id: PanelTab; label: string; icon: IconName }[] = [
    { id: 'threads', label: 'Threads', icon: 'threads' },
    { id: 'context', label: 'Context', icon: 'book' },
    { id: 'scheduled', label: 'Scheduled', icon: 'automations' },
    ...views.map(({ id, title }) => ({
      id: `view:${id}` as const,
      label: title,
      icon: 'view' as const,
    })),
  ];
  // A tab of another brand is not here.
  const current = tabs.some(({ id }) => id === tab) ? tab : 'threads';
  const view = views.find(({ id }) => `view:${id}` === current);

  const addView = async () => {
    const id = newId('view');
    await setViews(placeId, [...views, { id, title: 'New view' }]);
    setPanel({ tab: `view:${id}` });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = tabs.findIndex(({ id }) => id === current);
    const next = (at + step + tabs.length) % tabs.length;
    setPanel({ tab: tabs[next].id });
    bar.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus();
  };

  return (
    <div className="b-page b-panel-in">
      <header className="b-panel-h">
        <div
          ref={bar}
          className="b-panel-tabs"
          role="tablist"
          aria-label="Panel"
          onKeyDown={onKeyDown}
        >
          {tabs.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`b-tab-${id}`}
              aria-selected={id === current}
              aria-controls="b-panel-room"
              tabIndex={id === current ? 0 : -1}
              onClick={() => setPanel({ tab: id })}
            >
              <Icon name={icon} className="b-s" />
              <span>{label}</span>
              {id === 'threads' && waiting > 0 && (
                <b className="b-count" aria-label={`${waiting} waiting for you`}>
                  {waiting}
                </b>
              )}
            </button>
          ))}
        </div>
        <IconBtn
          icon="plus"
          label="Add a view of your own"
          className="b-sm b-panel-add"
          onClick={() => void addView()}
        />
        <PanelButtons />
      </header>
      <div
        id="b-panel-room"
        className={cn('b-panel-b', view && 'b-full')}
        role="tabpanel"
        aria-labelledby={`b-tab-${current}`}
      >
        {current === 'threads' && <ThreadsTab threads={threads} loading={loading} error={error} />}
        {current === 'context' && <ContextTab />}
        {current === 'scheduled' && <ScheduledTab />}
        {view && <CustomTab key={view.id} view={view} />}
      </div>
    </div>
  );
}
