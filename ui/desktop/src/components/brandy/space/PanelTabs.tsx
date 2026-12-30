import { useEffect, useRef } from 'react';
import { cn } from '../../../utils';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { BrowserPanel } from '../browser/BrowserPanel';
import { openInBrowser, useBrowser } from '../browser/browser';
import { MoreMenu } from '../menu';
import { useDue } from '../reminders/reminders';
import { RemindersTab } from '../reminders/RemindersTab';
import { TerminalTab } from '../terminal/TerminalTab';
import { openTerminal, useTerminals } from '../terminal/terminals';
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
  const terminals = useTerminals(placeId);
  const pages = useBrowser().tabs;
  const { threads, loading, error } = useThreads();
  const counts: Partial<Record<PanelTab, number>> = {
    threads: threads.filter(({ group }) => group === 'waiting').length,
    reminders: useDue().length,
  };
  const bar = useRef<HTMLDivElement>(null);

  const tabs: { id: PanelTab; label: string; icon: IconName }[] = [
    { id: 'threads', label: 'Threads', icon: 'threads' },
    { id: 'context', label: 'Context', icon: 'book' },
    { id: 'scheduled', label: 'Scheduled', icon: 'automations' },
    { id: 'reminders', label: 'Reminders', icon: 'bell' },
    ...(pages.length > 0
      ? [{ id: 'browser' as const, label: 'Browser', icon: 'globe' as const }]
      : []),
    ...views.map(({ id, title }) => ({
      id: `view:${id}` as const,
      label: title,
      icon: 'view' as const,
    })),
    ...terminals.map(({ id, title }) => ({
      id: `term:${id}` as const,
      label: title,
      icon: 'terminal' as const,
    })),
  ];
  // A tab of another brand is not here.
  const current = tabs.some(({ id }) => id === tab) ? tab : 'threads';
  const view = views.find(({ id }) => `view:${id}` === current);
  const terminal = terminals.find(({ id }) => `term:${id}` === current);

  useEffect(() => {
    bar.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current, tabs.length]);

  const addView = async () => {
    const id = newId('view');
    await setViews(placeId, [...views, { id, title: 'New view' }]);
    setPanel({ tab: `view:${id}` });
  };

  const addTerminal = () =>
    openTerminal(placeId).catch((error) =>
      toastError({
        title: 'Could not open a terminal',
        msg: errorMessage(error, 'Try again in a moment.'),
      })
    );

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
              title={label}
              aria-selected={id === current}
              aria-controls="b-panel-room"
              tabIndex={id === current ? 0 : -1}
              onClick={() => setPanel({ tab: id })}
            >
              <Icon name={icon} className="b-s" />
              <span>{label}</span>
              {!!counts[id] && (
                <b className="b-count" aria-label={`${counts[id]} waiting for you`}>
                  {counts[id]}
                </b>
              )}
            </button>
          ))}
        </div>
        <MoreMenu
          label="Add to the panel"
          align="start"
          button={<IconBtn icon="plus" label="Add to the panel" className="b-sm b-panel-add" />}
          items={[
            { icon: 'globe', label: 'Browser tab', onSelect: () => void openInBrowser() },
            { icon: 'terminal', label: 'Terminal', onSelect: () => void addTerminal() },
            { icon: 'view', label: 'A view of your own', onSelect: () => void addView() },
          ]}
        />
        <PanelButtons />
      </header>
      <div
        id="b-panel-room"
        className={cn(
          'b-panel-b',
          (view || terminal || current === 'browser') && 'b-full',
          terminal && 'b-term-page',
          current === 'browser' && 'b-br-page'
        )}
        role="tabpanel"
        aria-labelledby={`b-tab-${current}`}
      >
        {current === 'threads' && <ThreadsTab threads={threads} loading={loading} error={error} />}
        {current === 'context' && <ContextTab />}
        {current === 'scheduled' && <ScheduledTab />}
        {current === 'reminders' && <RemindersTab />}
        {current === 'browser' && <BrowserPanel />}
        {view && <CustomTab key={view.id} view={view} />}
        {terminal && <TerminalTab key={terminal.id} terminal={terminal} />}
      </div>
    </div>
  );
}
