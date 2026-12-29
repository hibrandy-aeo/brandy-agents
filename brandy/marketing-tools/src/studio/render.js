// Hands a page to the app, which draws it in a hidden window of its own. The two talk through a
// folder: job.json goes in, the drawn files and done.json come out.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const POLL_MS = 80;
const PICKUP_MS = 20_000;
const NOBODY = 'Files are drawn by the Brandy Agents app, and it does not answer. Ask the user to restart the app. Until then, give the text in the chat.';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Gives every picture a page uses an address inside the job. */
export function fileList() {
  const files = [];
  const add = (file) => {
    if (!file) return '';
    const at = files.indexOf(file);
    return `/files/${at < 0 ? files.push(file) - 1 : at}`;
  };
  return { files, add };
}

/** Resolves to { outputs: [path], info }. The caller moves the files and then calls clean(). */
export async function render(job, { seconds = 120, configDir = process.env.BRANDY_CONFIG_DIR } = {}) {
  if (!configDir) throw new Error(NOBODY);
  const id = randomUUID();
  const dir = path.join(configDir, 'brandy', 'studio', 'jobs', id);
  mkdirSync(dir, { recursive: true });
  const clean = () => rmSync(dir, { recursive: true, force: true });
  const write = (name, value) => {
    writeFileSync(path.join(dir, `${name}.tmp`), JSON.stringify(value));
    renameSync(path.join(dir, `${name}.tmp`), path.join(dir, name));
  };
  const start = Date.now();
  // The app skips a job once nobody waits for it any more.
  write('job.json', { ...job, id, until: start + seconds * 1000 });
  try {
    for (;;) {
      await wait(POLL_MS);
      const done = path.join(dir, 'done.json');
      if (existsSync(done)) {
        const { error, outputs = [], info = {} } = JSON.parse(readFileSync(done, 'utf8'));
        if (error) throw new Error(error);
        return { outputs: outputs.map((name) => path.join(dir, path.basename(name))), info, clean };
      }
      // While another job is drawn, the app says so by touching this file.
      if (!existsSync(path.join(dir, 'seen')) && Date.now() - start > PICKUP_MS) throw new Error(NOBODY);
      if (Date.now() - start > seconds * 1000) throw new Error('Drawing this took too long. Try fewer or shorter slides, or one size at a time.');
    }
  } catch (error) {
    clean();
    throw error;
  }
}
