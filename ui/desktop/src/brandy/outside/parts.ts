/** The two parts of the app that live outside of it: "brandy" in a terminal, and in VS Code. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addTo, findEditors, installedVersion, pack, removeFrom, type Editor } from './shared';

export interface PartState {
  step: 'missing' | 'installed' | 'old';
  note: string;
  can: boolean;
}

export interface Part {
  state(): Promise<PartState>;
  install(): Promise<void>;
  remove(): Promise<void>;
}

const STORE_NOTE = 'Not in the version from the Microsoft Store yet.';
export const notInStore: Part = {
  state: async () => ({ step: 'missing', note: STORE_NOTE, can: false }),
  install: async () => {},
  remove: async () => {},
};

/** 0 = here, 1 = not there, 2 = the one of another copy of the app. */
const run = (file: string, args: string[]) =>
  new Promise<number>((resolve, reject) =>
    execFile(file, args, { windowsHide: true, timeout: 15_000 }, (error) => {
      if (!error) resolve(0);
      else if (typeof error.code === 'number') resolve(error.code);
      else reject(error);
    })
  );

const HOW_TO_START = 'Type "brandy" in a new terminal window.';

/** `folder` holds nothing but the "brandy" command. */
export class TerminalPart implements Part {
  constructor(
    private readonly folder: string,
    private readonly platform: string = process.platform,
    private readonly home = os.homedir()
  ) {}

  private get windows() {
    return this.platform === 'win32';
  }
  private get program() {
    return path.join(this.folder, this.windows ? 'brandy.exe' : 'brandy');
  }
  /** Mac and Linux have a folder of the user for this, so nothing else has to change. */
  private get link() {
    return path.join(this.home, '.local', 'bin', 'brandy');
  }

  private async look(): Promise<number> {
    if (this.windows) return run(this.program, ['--path-state']);
    const target = await fs.promises.readlink(this.link).catch(() => null);
    if (!target) return 1;
    return target === this.program ? 0 : 2;
  }

  async state(): Promise<PartState> {
    if (!fs.existsSync(this.program)) {
      return { step: 'missing', note: 'Install Brandy Agents again to get this part.', can: false };
    }
    const found = await this.look();
    const step = found === 0 ? 'installed' : found === 2 ? 'old' : 'missing';
    return { step, note: step === 'installed' ? HOW_TO_START : '', can: true };
  }

  async install(): Promise<void> {
    if (!this.windows) {
      await fs.promises.mkdir(path.dirname(this.link), { recursive: true });
      await this.unlink();
      return fs.promises.symlink(this.program, this.link);
    }
    if ((await run(this.program, ['--path-add'])) !== 0) {
      throw new Error('Windows did not let the app add the command.');
    }
  }

  async remove(): Promise<void> {
    if (!this.windows) return this.unlink();
    if ((await run(this.program, ['--path-remove'])) !== 0) {
      throw new Error('Windows did not let the app remove the command.');
    }
  }

  /** Another program could have the same name. That one stays. */
  private async unlink(): Promise<void> {
    if ((await this.look()) !== 1) await fs.promises.rm(this.link, { force: true });
  }
}

/** `folder` is the extension as it came with this version of the app. */
export class EditorPart implements Part {
  constructor(
    private readonly folder: string,
    private readonly find: () => Editor[] = findEditors
  ) {}

  private get version(): string {
    return JSON.parse(fs.readFileSync(path.join(this.folder, 'package.json'), 'utf8')).version;
  }

  async state(): Promise<PartState> {
    const editors = this.find();
    if (editors.length === 0) {
      return { step: 'missing', note: 'VS Code is not on this computer.', can: false };
    }
    const found = editors.map(installedVersion).filter((version) => version !== null);
    if (found.length === 0) return { step: 'missing', note: '', can: true };
    const old = found.some((version) => version !== this.version);
    return {
      step: old ? 'old' : 'installed',
      note: 'Click the Brandy icon on the left side of VS Code.',
      can: true,
    };
  }

  /** Into every VS Code here. `again` only renews it where it already is. */
  async install(again = false): Promise<void> {
    const editors = this.find().filter((editor) => !again || installedVersion(editor) !== null);
    if (editors.length === 0) throw new Error('VS Code is not on this computer.');
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'brandy-vscode-'));
    try {
      const file = path.join(dir, 'brandy-agents.vsix');
      pack(this.folder, file);
      for (const editor of editors) await addTo(editor, file);
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true });
    }
  }

  async remove(): Promise<void> {
    for (const editor of this.find()) {
      if (installedVersion(editor) !== null) await removeFrom(editor);
    }
  }
}
