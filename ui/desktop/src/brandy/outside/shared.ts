/** The code that the app has in common with the terminal program and the VS Code extension. */
// @ts-expect-error -- plain JavaScript that VS Code loads as it is
import * as editors from '../../../../../brandy/vscode-extension/src/editors.mjs';
// @ts-expect-error -- see above
import * as link from '../../../../../brandy/vscode-extension/src/link.mjs';
// @ts-expect-error -- see above
import { pack as untypedPack } from '../../../../../brandy/vscode-extension/src/pack.mjs';

export interface Editor {
  name: string;
  command: string;
  extensions: string;
}

export const FOR_TERMINAL: string = link.FOR_TERMINAL;
export const SPEAKS: number = link.SPEAKS;
export const recordFile: (configDir: string) => string = link.recordFile;
export const lines: (onMessage: (message: never) => void) => (chunk: string) => void = link.lines;
export const findEditors: () => Editor[] = editors.findEditors;
export const installedVersion: (editor: Editor) => string | null = editors.installedVersion;
export const addTo: (editor: Editor, vsix: string) => Promise<string> = editors.addTo;
export const removeFrom: (editor: Editor) => Promise<string> = editors.removeFrom;
export const pack: (folder: string, out: string) => string = untypedPack;
