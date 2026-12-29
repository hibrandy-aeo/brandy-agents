import { useCallback, useEffect, useState } from 'react';
import { deleteMcpApp, exportMcpApp, listMcpApps } from '../../acp/mcp-apps';
import { toastError } from '../../toasts';
import type { GooseApp } from '../../types/apps';
import { errorMessage, formatAppName } from '../../utils/conversionUtils';
import { MoreMenu } from './menu';
import { Btn, Confirm, Sheet } from './ui';

/** The engine always adds a sample clock. It has no place in a marketing app. */
const isOwn = (app: GooseApp) => app.mcpServers?.includes('apps') && app.name !== 'clock';

function useSmallApps() {
  const [apps, setApps] = useState<GooseApp[]>([]);
  const load = useCallback(() => {
    listMcpApps()
      .then((all) => setApps(all.filter(isOwn)))
      .catch((e) => console.warn('Could not list the small apps:', e));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener('platform-event', load);
    return () => window.removeEventListener('platform-event', load);
  }, [load]);
  return { apps, load };
}

async function saveCopy(app: GooseApp) {
  const url = URL.createObjectURL(new Blob([await exportMcpApp(app.name)], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${app.name}.html`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Calculators, trackers and dashboards that agents built. Shows nothing until there is one. */
export function SmallApps() {
  const { apps, load } = useSmallApps();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<GooseApp | null>(null);

  if (!apps.length) return null;

  const act = (work: Promise<unknown>, title: string) =>
    void work.catch((e) => toastError({ title, msg: errorMessage(e, 'Try again.') }));

  const remove = async (app: GooseApp) => {
    await deleteMcpApp(app.name);
    await window.electron.closeApp(app.name).catch(() => undefined);
    load();
  };

  return (
    <>
      <button className="b-link b-smallapps" onClick={() => setOpen(true)}>
        Small apps ({apps.length})
      </button>
      {open && (
        <Sheet label="Small apps" onClose={() => setOpen(false)}>
          <h2 className="b-h2">Small apps</h2>
          <p className="b-sheet-p">
            Tools your agents built for you. Each one opens in its own window.
          </p>
          <ul className="b-setrows">
            {apps.map((app) => (
              <li key={app.uri}>
                <div>
                  <b>{formatAppName(app.name)}</b>
                  {app.description && <p>{app.description}</p>}
                </div>
                <Btn
                  onClick={() =>
                    act(window.electron.launchApp(app), `Could not open ${formatAppName(app.name)}`)
                  }
                >
                  Open
                </Btn>
                <MoreMenu
                  label={`More for ${formatAppName(app.name)}`}
                  items={[
                    {
                      icon: 'download',
                      label: 'Save a copy',
                      onSelect: () => act(saveCopy(app), 'Could not save a copy'),
                    },
                    { icon: 'bin', label: 'Delete', onSelect: () => setDeleting(app) },
                  ]}
                />
              </li>
            ))}
          </ul>
          <div className="b-act b-end">
            <Btn onClick={() => setOpen(false)}>Close</Btn>
          </div>
        </Sheet>
      )}
      {deleting && (
        <Confirm
          title={`Delete ${formatAppName(deleting.name)}?`}
          text="The small app and anything saved inside it are gone after this."
          action="Delete app"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            act(remove(deleting), 'Could not delete the small app');
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
