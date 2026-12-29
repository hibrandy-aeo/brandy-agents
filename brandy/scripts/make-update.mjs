// Writes updates.json, the list that the app reads to find a newer version.
// Use: node brandy/scripts/make-update.mjs <folder with the files of a release>
// The folder then is a place for updates: give the app its path, or put all of it on the web.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const desktop = new URL('../../ui/desktop/', import.meta.url);
const read = (name) => JSON.parse(fs.readFileSync(new URL(name, desktop), 'utf8'));
const KINDS = {
  'windows-setup.exe': 'win32-x64-setup',
  'windows-x64.zip': 'win32-x64',
  'mac-arm64.zip': 'darwin-arm64',
  'mac-x64.zip': 'darwin-x64',
  'linux-x64.zip': 'linux-x64',
};

const folder = process.argv[2];
const { version } = read('package.json');
const news = read('src/brandy/news.json');
if (news[0].version !== version) throw new Error(`news.json has nothing about ${version}`);

const files = {};
for (const [ending, kind] of Object.entries(KINDS)) {
  const name = `Brandy-Agents-${version}-${ending}`;
  const file = path.join(folder, name);
  if (!fs.existsSync(file)) continue;
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  files[kind] = { name, size: fs.statSync(file).size, sha256: hash.digest('hex') };
}
if (Object.keys(files).length === 0) throw new Error(`No files of ${version} in ${folder}`);

fs.writeFileSync(path.join(folder, 'updates.json'), JSON.stringify({ version, news, files }, null, 2));
console.log(`${version}: ${Object.keys(files).join(', ')}`);
