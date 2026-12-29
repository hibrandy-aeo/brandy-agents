import fs from 'node:fs';
import path from 'node:path';
import type { Artifact } from './api';

const LOOK_EVERY_MS = 700;

/** The files that agents made with the app's own tools, each with a note that says what it is. */
export class Artifacts {
  private readonly dir: string;
  readonly previews: string;

  constructor(configDir: string) {
    this.dir = path.join(configDir, 'brandy', 'artifacts');
    this.previews = path.join(configDir, 'brandy', 'studio', 'previews');
  }

  private names(): string[] {
    try {
      return fs.readdirSync(this.dir).filter((name) => name.endsWith('.json'));
    } catch {
      return [];
    }
  }

  /** Newest first, without the ones whose files are gone. */
  list(): Artifact[] {
    return this.names()
      .flatMap((name) => {
        try {
          const artifact = JSON.parse(
            fs.readFileSync(path.join(this.dir, name), 'utf8')
          ) as Artifact;
          const files = artifact.files.filter((file) => fs.existsSync(file.path));
          return files.length > 0 ? [{ ...artifact, files }] : [];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.madeAt - a.madeAt);
  }

  /** The files stay. The engine gives the id of a deleted chat to a new one, which did not make them. */
  forgetChat(session: string): void {
    for (const name of this.names()) {
      const file = path.join(this.dir, name);
      try {
        const artifact = JSON.parse(fs.readFileSync(file, 'utf8')) as Artifact;
        if (artifact.session !== session) continue;
        fs.writeFileSync(file, JSON.stringify({ ...artifact, session: null }));
      } catch {
        // Half written by a tool. It is not one of a deleted chat then.
      }
    }
  }

  watch(onChange: (artifacts: Artifact[]) => void): void {
    const state = () =>
      this.names()
        .map((name) => {
          const stat = fs.statSync(path.join(this.dir, name), { throwIfNoEntry: false });
          return `${name}:${stat?.mtimeMs}`;
        })
        .join();
    let before = state();
    setInterval(() => {
      const now = state();
      if (now === before) return;
      before = now;
      onChange(this.list());
    }, LOOK_EVERY_MS).unref?.();
  }
}
