import { app, dialog, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isInstallerManaged } from '../utils/githubUpdater';
import { shimsRoot } from '../utils/winShims';
import type { KeptData } from './api';
import { fromStore, removalPage } from './microsoftStore';

export function howToUninstall(): KeptData['uninstall'] {
  if (fromStore) return 'store';
  if (isInstallerManaged(app.getPath('exe'))) return 'installer';
  return process.platform === 'darwin' ? 'bin' : 'hand';
}

function removeFolder(folder: string): void {
  try {
    fs.rmSync(folder, { recursive: true, force: true });
  } catch {
    // The app still uses a file in it, and none of those hold anything of the user.
  }
}

async function removeByHand(place: string): Promise<void> {
  shell.showItemInFolder(place);
  await dialog.showMessageBox({
    message: 'One last step',
    detail: `Delete “${path.basename(place)}” in the folder that just opened. Then Brandy Agents is gone from this computer.`,
    buttons: ['OK'],
  });
}

/** Runs instead of the app, in the start after the user picked "Uninstall". */
export async function uninstall(protocol: string, nothingLeft: boolean): Promise<void> {
  const exe = app.getPath('exe');
  const how = howToUninstall();
  if (how !== 'store') app.removeAsDefaultProtocolClient(protocol);

  if (how === 'installer') {
    const folder = path.dirname(exe);
    const program = path.join(folder, `Uninstall ${path.basename(exe, '.exe')}.exe`);
    // The uninstaller asks once more, and with this it also takes the empty folders.
    const options = nothingLeft ? ['/currentuser', '--delete-app-data'] : ['/currentuser'];
    spawn(program, options, { cwd: os.tmpdir(), detached: true, stdio: 'ignore' }).unref();
  } else {
    if (nothingLeft) removeFolder(app.getPath('userData'));
    if (process.platform === 'win32') removeFolder(shimsRoot());
    if (how === 'store') {
      await shell.openExternal(removalPage(exe));
    } else if (how === 'bin') {
      const bundle = path.resolve(exe, '../../..');
      await shell.trashItem(bundle).catch(() => removeByHand(bundle));
    } else {
      const folder = path.dirname(exe);
      // A copy that was unpacked between other files has no folder of its own to delete.
      await removeByHand(/^brandy agents/i.test(path.basename(folder)) ? folder : exe);
    }
  }
  app.exit(0);
}
