/**
 * Writes the two papers in brandy/legal that follow from other files:
 * - privacy.html from PRIVACY.md, which the app opens in the browser
 * - THIRD-PARTY-NOTICES.txt from the npm packages that are installed for the app
 * build.sh runs it. Run `pnpm install` in ui and `bun install` in brandy/claude-agent first.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from '../marketing-tools/vendor/marked/marked.esm.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const legal = path.join(root, 'brandy/legal');
const FREE = /^\(?(MIT|MIT-0|ISC|Apache-2\.0|BSD-[23]-Clause|0BSD|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|Python-2\.0|Zlib)\b/;
/** Not free to pass on. The app gets them from npm when a person connects Claude. */
const NOT_OURS_TO_SHIP = /^@anthropic-ai\//;

function read(dir) {
  const about = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const texts = fs
    .readdirSync(dir)
    .filter((file) => /^(licen[cs]e|copying|notice)/i.test(file) && fs.statSync(path.join(dir, file)).isFile())
    .sort()
    .map((file) => fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r/g, '').trim());
  const { license, licenses, author, repository, homepage } = about;
  const kind = license?.type ?? license ?? licenses?.map((one) => one.type ?? one).join(' OR ') ?? 'unknown';
  return {
    name: about.name,
    version: about.version,
    kind,
    by: author?.name ?? (typeof author === 'string' ? author.replace(/ *[<(].*/, '') : ''),
    from: (repository?.url ?? (typeof repository === 'string' ? repository : homepage) ?? '').replace(/^git\+|\.git$/g, ''),
    text: texts.join('\n\n'),
  };
}

/** Where Node would find this package, seen from a folder. */
function find(name, from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const at = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(at, 'package.json'))) return fs.realpathSync(at);
    if (dir === path.dirname(dir)) return undefined;
  }
}

/** Everything that this package needs when it runs, and what that needs in turn. */
function packagesOf(start) {
  const seen = new Map();
  const walk = (dir) => {
    const { dependencies = {}, optionalDependencies = {}, peerDependencies = {} } = JSON.parse(
      fs.readFileSync(path.join(dir, 'package.json'), 'utf8')
    );
    for (const name of Object.keys({ ...dependencies, ...optionalDependencies, ...peerDependencies })) {
      const at = find(name, dir);
      if (!at && dependencies[name] && !optionalDependencies[name])
        throw new Error(`${name} is missing. Install the packages of ${start} first.`);
      if (!at || seen.has(at)) continue;
      seen.set(at, read(at));
      walk(at);
    }
  };
  walk(start);
  return [...seen.values()].filter(({ name }) => !NOT_OURS_TO_SHIP.test(name));
}

function notices(packages) {
  const all = [...new Map(packages.map((one) => [`${one.name}@${one.version}`, one])).values()].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1
  );
  const odd = all.filter(({ kind }) => !FREE.test(kind));
  if (odd.length) throw new Error(`Look at these licenses first: ${odd.map((one) => `${one.name} (${one.kind})`).join(', ')}`);

  // Many packages share one text, word for word. Each text is printed once.
  const groups = new Map();
  for (const one of all) {
    const key = one.text.replace(/\s+/g, ' ');
    if (!groups.has(key)) groups.set(key, { text: one.text, of: [] });
    groups.get(key).of.push(one);
  }
  const line = '='.repeat(80);
  const parts = [...groups.values()].map(({ text, of }) => {
    const names = of.map((one) => `${one.name} ${one.version} (${one.kind})${one.from ? `  ${one.from}` : ''}`);
    const body =
      text ||
      `These packages name their license but bring no text of it. The texts are at https://spdx.org/licenses. Made by: ${[...new Set(of.map((one) => one.by || one.name))].join(', ')}.`;
    return `${line}\n${names.join('\n')}\n\n${body}\n`;
  });
  return `Packages from npm inside Brandy Agents, with their licenses\n${all.length} packages. What else is in the app is in NOTICE.txt.\n\n${parts.join('\n')}`;
}

const page = (body) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy note for Brandy Agents</title>
<style>
:root { color-scheme: light dark; --ink: #0a0a0a; --paper: #fff; --soft: #f4f1ff; --line: #ddd6f3; --link: #5234e0 }
@media (prefers-color-scheme: dark) { :root { --ink: #f6f4ff; --paper: #0a0a0a; --soft: #17132b; --line: #362e5c; --link: #b3a5ff } }
body { margin: 0; padding: 48px 24px 96px; background: var(--paper); color: var(--ink); font: 17px/1.6 Figtree, system-ui, sans-serif }
main { max-width: 760px; margin: auto }
h1 { font-size: 34px; line-height: 1.15; margin: 0 0 8px }
h2 { font-size: 21px; line-height: 1.3; margin: 44px 0 10px }
a { color: var(--link) }
li { margin: 6px 0 }
.wide { overflow-x: auto; margin: 16px 0 }
table { border-collapse: collapse; width: 100%; min-width: 640px; font-size: 15px; line-height: 1.5 }
th, td { text-align: left; vertical-align: top; padding: 10px 14px 10px 0; border-bottom: 1px solid var(--line) }
td:first-child { width: 28% }
</style>
<main>
${body.replace(/<table>/g, '<div class="wide"><table>').replace(/<\/table>/g, '</table></div>')}</main>
</html>
`;

fs.writeFileSync(
  path.join(legal, 'privacy.html'),
  page(marked.parse(fs.readFileSync(path.join(legal, 'PRIVACY.md'), 'utf8')))
);
const desktop = packagesOf(path.join(root, 'ui/desktop'));
const claude = packagesOf(path.join(root, 'brandy/claude-agent'));
fs.writeFileSync(path.join(legal, 'THIRD-PARTY-NOTICES.txt'), notices([...desktop, ...claude]));
console.log(`${desktop.length} packages of the app, ${claude.length} of the part for Claude Code`);
