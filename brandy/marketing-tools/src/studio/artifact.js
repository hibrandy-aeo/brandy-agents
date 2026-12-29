// Where finished files go, and the note that lets the app show them.
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { writeJson } from './look.js';
import { here } from '../here.js';

const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const studioDir = () => path.join(process.env.BRANDY_CONFIG_DIR, 'brandy', 'studio');
const readJson = (file, otherwise) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return otherwise;
  }
};

/** A name every system accepts, without the parts Windows reserves. */
export const fileName = (name) =>
  String(name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70)
    .replace(/^\.+|[. ]+$/g, '')
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)$/i, '$1 file') || 'Untitled';

/**
 * Puts drawn files in the working folder. Making a thing again replaces the version made in the same
 * chat, but never one of another chat or one the user has changed: that gets a new name beside it.
 * `drawn`: [{ from, name: 'instagram-1.png', type, ... }]; one file is named after the title,
 * several go in a folder of that name.
 */
export function keep({ title, kind, drawn, preview, session, page }) {
  const madeFile = path.join(studioDir(), 'made.json');
  const made = readJson(madeFile, {});
  const cwd = here();
  const asFolder = drawn.length > 2 || drawn.some((file) => file.name);
  const base = fileName(title);
  const targets = (name) =>
    drawn.map((file) => (asFolder ? path.join(cwd, name, file.name) : path.join(cwd, `${name}.${file.type}`)));
  const noteOf = (id) => path.join(process.env.BRANDY_CONFIG_DIR, 'brandy', 'artifacts', `${id}.json`);
  const ours = (file) => !existsSync(file) || made[file]?.hash === hash(file);
  const ofThisChat = (file) => !existsSync(file) || (readJson(noteOf(made[file]?.id), {}).session ?? null) === (session ?? null);
  let name = base;
  for (let n = 2; !targets(name).every((file) => ours(file) && ofThisChat(file)); n++) name = `${base} ${n}`;

  const paths = targets(name);
  const known = paths.map((file) => made[file]?.id).find(Boolean);
  const id = known ?? randomUUID();
  const folder = asFolder ? path.join(cwd, name) : cwd;
  mkdirSync(folder, { recursive: true });
  // A shorter carousel must not leave the last slides of the longer one behind.
  for (const [file, entry] of Object.entries(made)) {
    if (entry.id !== id || paths.includes(file)) continue;
    if (existsSync(file) && ours(file)) rmSync(file, { force: true });
    delete made[file];
  }
  drawn.forEach((file, i) => {
    const temp = `${paths[i]}.part`;
    copyFileSync(file.from, temp);
    try {
      renameSync(temp, paths[i]);
    } catch {
      rmSync(temp, { force: true });
      throw new Error(`"${path.basename(paths[i])}" is open in another program. Ask the user to close it, then try again.`);
    }
    made[paths[i]] = { id, hash: hash(paths[i]) };
  });
  writeJson(madeFile, made);

  const previews = path.join(studioDir(), 'previews');
  mkdirSync(previews, { recursive: true });
  const small = path.join(previews, `${id}.png`);
  if (preview) writeFileSync(small, readFileSync(preview));
  const artifact = {
    id,
    title,
    kind,
    folder,
    preview: preview ? small : '',
    files: [
      ...(page ? [{ path: page, name: path.basename(page), type: 'html' }] : []),
      ...drawn.map(({ from: _from, name: _name, ...more }, i) => ({ path: paths[i], name: path.basename(paths[i]), ...more })),
    ],
    madeAt: Date.now(),
  };
  writeJson(noteOf(id), { ...artifact, session: session ?? null });
  return artifact;
}
