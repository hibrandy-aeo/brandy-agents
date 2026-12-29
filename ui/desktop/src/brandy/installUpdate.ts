import { app } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isInstallerManaged,
  launchSwapScript,
  prepareUpdateInstall,
  resolveInstallTarget,
} from '../utils/githubUpdater';
import { fromStore } from './microsoftStore';

const byInstaller = () => isInstallerManaged(app.getPath('exe'));

export const updateKind = () =>
  fromStore ? 'store' : `${process.platform}-${process.arch}${byInstaller() ? '-setup' : ''}`;

/** Does all that can go wrong while the app is still open. What it gives must run last. */
export async function prepareInstall(file: string): Promise<() => Promise<void>> {
  if (byInstaller()) {
    return async () => {
      spawn(file, ['--updated'], { cwd: os.tmpdir(), detached: true, stdio: 'ignore' }).unref();
    };
  }
  const target = await resolveInstallTarget(app.getPath('exe'));
  try {
    fs.accessSync(target.targetPath, fs.constants.W_OK);
    fs.accessSync(path.dirname(target.targetPath), fs.constants.W_OK);
  } catch {
    throw new Error(
      process.platform === 'darwin'
        ? 'Move Brandy Agents to the Applications folder, open it from there and try again.'
        : `Brandy Agents may not change its own folder, ${target.targetPath}.`
    );
  }
  const swap = await prepareUpdateInstall({ archivePath: file, ...target, pid: process.pid });
  return () => launchSwapScript(swap);
}
