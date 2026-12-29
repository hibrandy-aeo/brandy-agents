/**
 * The copy from the Microsoft Store. Windows installs, updates and removes it, and starts it as
 * `brandy/windows/store/package/AppxManifest.xml` says.
 */
import os from 'node:os';
import path from 'node:path';

export const fromStore = process.windowsStore === true;

/** Pages of Windows where people do what the app does itself in the copy from our own download. */
export const WINDOWS_PAGES = {
  updates: 'ms-windows-store://downloadsandupdates',
  startup: 'ms-settings:startupapps',
};

/** What Chrome starts. The folder of a Store app changes with each version, this place does not. */
export const lastingToolsProgram = () =>
  path.join(
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'),
    'Microsoft',
    'WindowsApps',
    'brandy-tools.exe'
  );

/** Where Windows removes the app. Its folder is called name_version_processor__publisher. */
export function removalPage(exe: string): string {
  const [, name, publisher] = exe.match(/\\WindowsApps\\([^\\_]+)_[^\\]+_([^\\_]+)\\/i) ?? [];
  return name ? `ms-settings:appsfeatures-app?${name}_${publisher}` : 'ms-settings:appsfeatures';
}
