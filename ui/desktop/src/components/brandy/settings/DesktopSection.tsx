import { useEffect } from 'react';
import type { BackgroundSettings, WhenClosed } from '../../../brandy/api';
import { Btn, Toggle } from '../ui';
import { RamRows } from './RamRows';
import { Row, Rows } from './rows';
import { useKept } from '../kept';

const { brandy, fromStore, platform } = window.electron;
const MAC = platform === 'darwin';

function Background() {
  const [settings, setSettings] = useKept<BackgroundSettings | null>('background', null);
  const [tray, setTray] = useKept<boolean | null>('tray', null);
  const [dock, setDock] = useKept<boolean | null>('dock', null);
  const [awake, setAwake] = useKept<boolean | null>('awake', null);

  useEffect(() => {
    void window.electron.brandy.background.get().then(setSettings);
    void window.electron.getMenuBarIconState().then(setTray);
    void window.electron.getWakelockState().then(setAwake);
    if (MAC) void window.electron.getDockIconState().then(setDock);
  }, [setAwake, setDock, setSettings, setTray]);

  const save = async (change: Partial<BackgroundSettings>) => {
    const next = { ...settings!, ...change };
    setSettings(next);
    await window.electron.brandy.background.set(next);
    setTray(await window.electron.getMenuBarIconState());
  };
  const saveTray = async (on: boolean) => {
    // Without either icon there would be no way back to a hidden window.
    if (!on && dock === false) await saveDock(true);
    if (await window.electron.setMenuBarIcon(on)) setTray(on);
  };
  const saveDock = async (on: boolean) => {
    if (!on && !tray && (await window.electron.setMenuBarIcon(true))) setTray(true);
    if (await window.electron.setDockIcon(on)) setDock(on);
  };
  const saveAwake = async (on: boolean) => {
    if (await window.electron.setWakelock(on)) setAwake(on);
  };

  return (
    <Rows title="In the background">
      <Row
        title="When you close the window"
        help="In the background, jobs and schedules go on. The icon next to the clock opens the window again."
      >
        <select
          className="b-input"
          aria-label="When you close the window"
          value={settings?.whenClosed ?? 'ask'}
          disabled={!settings}
          onChange={(event) => void save({ whenClosed: event.target.value as WhenClosed })}
        >
          <option value="ask">Ask me</option>
          <option value="keep">Run in the background</option>
          <option value="quit">Quit</option>
        </select>
      </Row>
      {platform !== 'linux' && (
        <Row
          title="Open when the computer starts"
          help={fromStore && 'Switch on Brandy Agents under Startup apps.'}
        >
          {fromStore ? (
            <Btn onClick={() => void brandy.windowsPage('startup')}>Open Windows settings</Btn>
          ) : (
            <Toggle
              label="Open when the computer starts"
              on={settings?.openAtLogin ?? false}
              disabled={!settings}
              onChange={(openAtLogin) => void save({ openAtLogin })}
            />
          )}
        </Row>
      )}
      <Row title="Keep the computer awake" help="Long jobs go on while you are away.">
        <Toggle
          label="Keep the computer awake"
          on={awake ?? false}
          disabled={awake === null}
          onChange={(on) => void saveAwake(on)}
        />
      </Row>
      <Row
        title={MAC ? 'Icon in the menu bar' : 'Icon next to the clock'}
        help={settings?.whenClosed === 'keep' ? 'Needed while the app keeps running.' : undefined}
      >
        <Toggle
          label={MAC ? 'Icon in the menu bar' : 'Icon next to the clock'}
          on={tray ?? false}
          disabled={tray === null || settings?.whenClosed === 'keep'}
          onChange={(on) => void saveTray(on)}
        />
      </Row>
      {MAC && (
        <Row title="Icon in the Dock">
          <Toggle
            label="Icon in the Dock"
            on={dock ?? false}
            disabled={dock === null}
            onChange={(on) => void saveDock(on)}
          />
        </Row>
      )}
    </Rows>
  );
}

export function DesktopSection() {
  return (
    <>
      <Background />
      <RamRows />
    </>
  );
}
