import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lastingToolsProgram, removalPage } from '../microsoftStore';

const manifest = fs.readFileSync(
  path.join(__dirname, '../../../../../brandy/windows/store/package/AppxManifest.xml'),
  'utf8'
);

describe('the copy from the Microsoft Store', () => {
  it('opens its own page in the Windows settings to be removed', () => {
    const folder = 'C:\\Program Files\\WindowsApps\\Brandilite.Agents_1.5.5.0_x64__abc123def4567';
    expect(removalPage(`${folder}\\app\\Brandy Agents.exe`)).toBe(
      'ms-settings:appsfeatures-app?Brandilite.Agents_abc123def4567'
    );
    expect(removalPage('D:\\test\\Brandy Agents.exe')).toBe('ms-settings:appsfeatures');
  });

  it('starts what Chrome and Windows start by the names in the manifest', () => {
    expect(manifest).toContain(`Alias="${path.basename(lastingToolsProgram())}"`);
    const background = fs.readFileSync(path.join(__dirname, '../background.ts'), 'utf8');
    const [, hidden] = background.match(/START_HIDDEN = '(.+)'/)!;
    expect(manifest).toContain(`uap10:Parameters="${hidden}"`);
  });
});
