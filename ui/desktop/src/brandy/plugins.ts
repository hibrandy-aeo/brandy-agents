/**
 * Adds plugins made for Claude, Codex, Goose and similar tools. Only skills, agents and
 * connections are taken over. A plugin's own hooks are left out, because they would run
 * programs without the user seeing it.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { InstalledPlugin, OwnPlugin, PluginFile, PluginPreview, PluginServer } from './api';
import { createSource, slugify } from './sources';
import { unzip } from './zip';

const MANIFESTS = [
  '.claude-plugin/plugin.json',
  '.codex-plugin/plugin.json',
  '.goose-plugin/plugin.json',
  '.plugin/plugin.json',
  'plugin.json',
];
const RECORD = '.brandy-plugin.json';
const OWN = new Set(['guardrails']);
const SKIP = new Set(['.git', 'node_modules', '.github', '__MACOSX', '.DS_Store']);
const ARCHIVE = /\.(zip|plugin)$/i;
const TEXT = /\.(md|mdx|markdown|txt|json|ya?ml|toml|csv|html|css|js|mjs|cjs|ts|py|sh|xml|svg)$/i;
const MAX_TEXT = 400 * 1024;
const MAX_DOWNLOAD = 60 * 1024 * 1024;
const MAX_BYTES = 200 * 1024 * 1024;
const MAX_FILES = 8000;

type Fetch = (url: string) => Promise<Response>;
type Json = Record<string, unknown>;

interface Doc {
  name: string;
  description: string;
  /** False when the description is only a guess from the text. */
  described: boolean;
  body: string;
}

const isFile = (file: string) => !!fs.statSync(file, { throwIfNoEntry: false })?.isFile();
const isDir = (file: string) => !!fs.statSync(file, { throwIfNoEntry: false })?.isDirectory();
const asText = (value: unknown) => (typeof value === 'string' ? value : '');
const asObject = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const dirsIn = (dir: string) =>
  isDir(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name))
        .map((entry) => path.join(dir, entry.name))
    : [];
const markdownIn = (dir: string) =>
  isDir(dir)
    ? fs
        .readdirSync(dir)
        .filter((name) => /\.md$/i.test(name) && !/^readme\.md$/i.test(name))
        .map((name) => path.join(dir, name))
    : [];

function readJson(file: string): Json {
  try {
    return asObject(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return {};
  }
}

/** Reads the few header fields that skills and agents share. */
export function readDoc(file: string, fallback: string): Doc {
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const header = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const fields: Record<string, string> = {};
  let key = '';
  for (const line of header?.[1].split('\n') ?? []) {
    const field = line.match(/^([\w-]+):\s*(.*)$/);
    if (field) {
      key = field[1].toLowerCase();
      fields[key] = /^[|>][+-]?$/.test(field[2]) ? '' : field[2].trim();
    } else if (key && /^\s+\S/.test(line)) {
      fields[key] = `${fields[key]} ${line.trim()}`.trim();
    }
  }
  const clean = (value = '') => value.replace(/^(["'])([\s\S]*)\1$/, '$2').trim();
  const body = (header ? text.slice(header[0].length) : text).trim();
  const firstLine = body.split('\n').find((line) => line.trim() && !line.startsWith('#')) ?? '';
  return {
    name: clean(fields.name) || fallback,
    description: clean(fields.description) || firstLine.slice(0, 200),
    described: !!clean(fields.description),
    body,
  };
}

function skillFolders(root: string): string[] {
  if (isFile(path.join(root, 'SKILL.md'))) return [root];
  const walk = (dir: string, depth: number): string[] =>
    dirsIn(dir).flatMap((child) =>
      isFile(path.join(child, 'SKILL.md')) ? [child] : depth > 0 ? walk(child, depth - 1) : []
    );
  return walk(path.join(root, 'skills'), 2);
}

function manifestOf(root: string): Json {
  const file = MANIFESTS.map((name) => path.join(root, name)).find(isFile);
  return file ? readJson(file) : readJson(path.join(root, 'gemini-extension.json'));
}

const authorOf = (manifest: Json) =>
  asText(manifest.author) || asText(asObject(manifest.author).name);

function serversOf(root: string, manifest: Json): PluginServer[] {
  const inline = manifest.mcpServers;
  const file = path.join(root, typeof inline === 'string' ? inline : '.mcp.json');
  const document = inside(root, file) && isFile(file) ? readJson(file) : {};
  const listed = {
    ...asObject(document.mcpServers ?? document),
    ...(typeof inline === 'object' ? asObject(inline) : {}),
  };
  return Object.entries(listed).flatMap(([name, value]): PluginServer[] => {
    const server = asObject(value);
    const url = asText(server.url) || asText(server.httpUrl);
    const strings = (from: unknown) =>
      Object.fromEntries(Object.entries(asObject(from)).map(([k, v]) => [k, String(v)]));
    if (url) return [{ name, type: 'http', url, headers: strings(server.headers) }];
    const command = asText(server.command);
    if (!command) return [];
    const args = Array.isArray(server.args) ? server.args.map(String) : [];
    return [{ name, type: 'program', command, args, env: strings(server.env) }];
  });
}

const inside = (root: string, file: string) => {
  const relative = path.relative(root, file);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

/** One folder can hold several listed plugins that each name their own skills. */
function listedSkills(root: string, listed: Json): string[] {
  if (!Array.isArray(listed.skills)) return skillFolders(root);
  return listed.skills
    .map((skill) => path.resolve(root, asText(skill)))
    .filter((dir) => inside(root, dir) && isFile(path.join(dir, 'SKILL.md')));
}

function preview(stage: string, root: string, listed: Json = {}): PluginPreview | null {
  const manifest = manifestOf(root);
  const doc = (file: string, fallback: string) => {
    const { name, description } = readDoc(file, fallback);
    return { name, description };
  };
  const skills = listedSkills(root, listed).map((dir) =>
    doc(path.join(dir, 'SKILL.md'), path.basename(dir))
  );
  const commands = markdownIn(path.join(root, 'commands')).map((file) =>
    doc(file, path.parse(file).name)
  );
  const agents = markdownIn(path.join(root, 'agents')).map((f) => doc(f, path.parse(f).name));
  const servers = serversOf(root, manifest);
  if (skills.length + commands.length + agents.length + servers.length === 0) return null;
  const name = asText(listed.name) || asText(manifest.name) || path.basename(root);
  return {
    id: `${path.relative(stage, root)}#${name}`,
    path: path.relative(stage, root),
    skillPaths: listedSkills(root, listed).map((dir) => path.relative(root, dir)),
    name,
    description: asText(manifest.description) || asText(listed.description),
    version: asText(manifest.version) || asText(listed.version),
    author: authorOf(manifest) || authorOf(listed),
    homepage: asText(manifest.homepage) || asText(manifest.repository) || asText(listed.homepage),
    skills,
    commands,
    agents,
    servers,
    hasHooks: isDir(path.join(root, 'hooks')) || !!manifest.hooks,
  };
}

export function findPlugins(stage: string): PluginPreview[] {
  const market = readJson(path.join(stage, '.claude-plugin', 'marketplace.json'));
  const listed = Array.isArray(market.plugins) ? market.plugins.map(asObject) : [];
  const fromMarket = listed.flatMap((entry) => {
    const root = path.resolve(stage, asText(entry.source) || '.');
    // A marketplace can also point at other repositories. Those are added by their own address.
    if (typeof entry.source !== 'string' || !inside(stage, root) || !isDir(root)) return [];
    return preview(stage, root, entry) ?? [];
  });
  if (fromMarket.length > 0) return fromMarket;

  const own = preview(stage, stage);
  if (own) return [own];
  const nested = [...dirsIn(path.join(stage, 'plugins')), ...dirsIn(stage)];
  return nested.flatMap((dir) => preview(stage, dir) ?? []);
}

export function parseGitHub(source: string): { repo: string; ref: string; folder: string } | null {
  const match = source
    .trim()
    .match(
      /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|github:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^/]+)(?:\/(.+?))?)?\/?$/
    );
  if (!match) return null;
  return { repo: `${match[1]}/${match[2]}`, ref: match[3] ?? 'HEAD', folder: match[4] ?? '' };
}

/** Unpacks regular files only. Links and paths that leave the folder are ignored. */
export function unpackTar(archive: Buffer, to: string): void {
  let offset = 0;
  let files = 0;
  let bytes = 0;
  let longName = '';
  const field = (start: number, length: number) =>
    archive.toString('utf8', offset + start, offset + start + length).split('\0')[0];
  while (offset + 512 <= archive.length && archive[offset] !== 0) {
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1) || '0';
    const start = offset + 512;
    if (!Number.isFinite(size) || start + size > archive.length) break;
    const data = archive.subarray(start, start + size);
    if (type === 'x') {
      longName = data.toString('utf8').match(/\d+ path=([^\n]+)\n/)?.[1] ?? '';
    } else if (type === 'L') {
      longName = data.toString('utf8').split('\0')[0];
    } else if (type !== 'g') {
      const prefix = field(345, 155);
      const name = longName || (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
      longName = '';
      // GitHub puts everything in one top folder.
      const relative = name.split('/').slice(1).join('/');
      const target = path.resolve(to, relative);
      const skipped = relative.split('/').some((part) => SKIP.has(part));
      if (type === '0' && relative && !skipped && inside(to, target)) {
        files += 1;
        bytes += size;
        if (files > MAX_FILES || bytes > MAX_BYTES) throw new Error('This plugin is too large.');
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, data);
      }
    }
    offset = start + Math.ceil(size / 512) * 512;
  }
}

export class Plugins {
  private readonly pluginsDir: string;
  private readonly stageRoot: string;
  private readonly stages = new Map<
    string,
    { root: string; source: string; plugins: PluginPreview[] }
  >();

  constructor(
    dataRoot: string,
    private readonly configDir: string,
    private readonly fetchUrl: Fetch
  ) {
    this.pluginsDir = path.join(dataRoot, '.agents', 'plugins');
    this.stageRoot = path.join(dataRoot, 'plugin-downloads');
    this.forgetDownloads();
  }

  /** With a name, only that one plugin of an address that holds many. */
  async inspect(
    source: string,
    only?: string
  ): Promise<{ stage: string; plugins: PluginPreview[] }> {
    this.forgetDownloads();
    const root = path.isAbsolute(source) ? this.localSource(source) : await this.download(source);
    const plugins = findPlugins(root).filter((plugin) => !only || plugin.name === only);
    if (plugins.length === 0) {
      throw new Error('There are no skills, agents or connections in this plugin.');
    }
    const stage = crypto.randomUUID();
    this.stages.set(stage, { root, source, plugins });
    return { stage, plugins };
  }

  /** More than a skill or two, so it has to be added as a plugin. */
  isPlugin(source: string): boolean {
    if (/\.plugin$/i.test(source)) return true;
    if (!isDir(source) && !ARCHIVE.test(source)) return false;
    const root = this.localSource(source);
    return (
      [...MANIFESTS, '.claude-plugin/marketplace.json', '.mcp.json', 'gemini-extension.json'].some(
        (file) => isFile(path.join(root, file))
      ) || ['commands', 'agents'].some((dir) => markdownIn(path.join(root, dir)).length > 0)
    );
  }

  /** What was looked at is of no use once it is added, or once something else is looked at. */
  private forgetDownloads(): void {
    this.stages.clear();
    fs.rmSync(this.stageRoot, { recursive: true, force: true });
  }

  private localSource(source: string): string {
    if (isDir(source)) return source;
    if (!isFile(source)) throw new Error('This file is not there any more.');
    if (!ARCHIVE.test(source)) throw new Error('Choose a .zip or .plugin file.');
    if (fs.statSync(source).size > MAX_DOWNLOAD) throw new Error('This plugin is too large.');
    const root = path.join(this.stageRoot, crypto.randomUUID());
    fs.mkdirSync(root, { recursive: true });
    unzip(fs.readFileSync(source), root, { files: MAX_FILES, bytes: MAX_BYTES });
    // Most programs put the zipped folder itself into the file.
    const inFile = fs.readdirSync(root).filter((name) => !SKIP.has(name));
    const [only] = inFile;
    const wrapped = inFile.length === 1 && isDir(path.join(root, only)) && !preview(root, root);
    return wrapped ? path.join(root, only) : root;
  }

  private async download(source: string): Promise<string> {
    const place = parseGitHub(source);
    if (!place) throw new Error('Paste a GitHub address such as github.com/name/plugin.');
    const response = await this.fetchUrl(
      `https://codeload.github.com/${place.repo}/tar.gz/${encodeURIComponent(place.ref)}`
    );
    if (response.status === 404) {
      throw new Error('GitHub has no public plugin at this address. Check the spelling.');
    }
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`);
    const archive = Buffer.from(await response.arrayBuffer());
    if (archive.length > MAX_DOWNLOAD) throw new Error('This plugin is too large.');
    const root = path.join(this.stageRoot, crypto.randomUUID());
    unpackTar(gunzipSync(archive, { maxOutputLength: MAX_BYTES * 2 }), root);
    const folder = path.resolve(root, place.folder);
    if (!inside(root, folder) || !isDir(folder)) {
      throw new Error('This address has no such folder on GitHub.');
    }
    return folder;
  }

  /** Returns the connections, which the app adds itself so the user can turn them on or off. */
  install(stage: string, ids: string[]): PluginServer[] {
    const staged = this.stages.get(stage);
    if (!staged) throw new Error('Look up the plugin again.');
    const wanted = staged.plugins.filter((plugin) => ids.includes(plugin.id));
    const servers = wanted.flatMap((plugin) => this.installOne(staged, plugin));
    this.forgetDownloads();
    return servers;
  }

  private installOne(
    { root, source }: { root: string; source: string },
    plugin: PluginPreview,
    own = false
  ): PluginServer[] {
    const from = path.resolve(root, plugin.path);
    const slug = slugify(plugin.name) || 'plugin';
    if (OWN.has(slug)) throw new Error(`${plugin.name} uses a name that the app needs.`);
    const target = path.join(this.pluginsDir, slug);
    const temp = path.join(this.stageRoot, `new-${crypto.randomUUID()}`);
    fs.mkdirSync(temp, { recursive: true });

    fs.cpSync(from, path.join(temp, 'files'), {
      recursive: true,
      filter: (file) =>
        !SKIP.has(path.basename(file)) &&
        path.basename(file) !== 'hooks' &&
        !fs.lstatSync(file).isSymbolicLink(),
    });
    const files = path.join(temp, 'files');
    for (const skillPath of plugin.skillPaths) {
      const folder = path.join(files, skillPath);
      const name = slugify(path.basename(skillPath ? folder : from)) || slug;
      fs.cpSync(folder, path.join(temp, 'skills', name), { recursive: true });
    }
    for (const file of markdownIn(path.join(files, 'commands'))) {
      const { name, description, body } = readDoc(file, path.parse(file).name);
      const folder = path.join(temp, 'skills', slugify(name) || slug);
      if (isDir(folder)) continue;
      fs.mkdirSync(folder, { recursive: true });
      const line = (text: string) =>
        JSON.stringify(text.replace(/\s+/g, ' ').replace(/-{3,}/g, '-'));
      fs.writeFileSync(
        path.join(folder, 'SKILL.md'),
        `---\nname: ${line(slugify(name) || slug)}\ndescription: ${line(description || name)}\n---\n\n${body}\n`
      );
    }

    const previous = this.record(slug);
    for (const agent of previous?.agents ?? []) this.removeAgent(agent);
    const agents = markdownIn(path.join(files, 'agents')).flatMap((file) => {
      const { name, description, body } = readDoc(file, path.parse(file).name);
      try {
        const title = /[A-Z ]/.test(name)
          ? name
          : name.replace(/[-_]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
        return [
          createSource(this.configDir, {
            kind: 'agent',
            title,
            description: description || title,
            content: body,
          }),
        ];
      } catch {
        // The user already has an agent with this name, and theirs stays.
        return [];
      }
    });

    const filesDir = path.join(target, 'files');
    const servers = plugin.servers.map((server): PluginServer => {
      const fill = (text: string) =>
        text.replace(/\$\{(?:CLAUDE_)?PLUGIN_ROOT\}|\$\{extensionPath\}/g, filesDir);
      return {
        ...server,
        command: server.command && fill(server.command),
        args: server.args?.map(fill),
        env:
          server.env &&
          Object.fromEntries(Object.entries(server.env).map(([key, value]) => [key, fill(value)])),
      };
    });
    if (!own && !servers.some((server) => server.type === 'program')) {
      fs.rmSync(files, { recursive: true, force: true });
    }

    const about: InstalledPlugin = {
      name: slug,
      description: plugin.description,
      version: plugin.version,
      source,
      author: plugin.author,
      homepage: plugin.homepage,
      skills: plugin.skills,
      commands: plugin.commands,
      agents,
      servers,
      hasHooks: plugin.hasHooks,
      own,
      addedAt: new Date().toISOString(),
    };
    const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
    fs.writeFileSync(path.join(temp, RECORD), json(about));
    fs.writeFileSync(
      path.join(temp, 'plugin.json'),
      json({ name: slug, version: plugin.version || '1.0.0', description: plugin.description })
    );

    fs.mkdirSync(this.pluginsDir, { recursive: true });
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(temp, target);
    return servers;
  }

  private record(slug: string): InstalledPlugin | null {
    const file = path.join(this.pluginsDir, slug, RECORD);
    if (!isFile(file)) return null;
    // Older versions of the app wrote down less.
    const older = {
      author: '',
      homepage: '',
      commands: [],
      hasHooks: false,
      own: false,
      addedAt: fs.statSync(file).mtime.toISOString(),
    };
    return { ...older, ...(readJson(file) as unknown as InstalledPlugin) };
  }

  /** What was added, as files to read. */
  files(name: string): PluginFile[] {
    const root = path.join(this.pluginsDir, slugify(name));
    const own = this.record(slugify(name))?.own;
    const from = own ? path.join(root, 'files') : root;
    const walk = (dir: string): PluginFile[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(file);
        if (!entry.isFile() || entry.name === RECORD) return [];
        const bytes = fs.statSync(file).size;
        return [
          {
            path: path.relative(from, file).split(path.sep).join('/'),
            text: TEXT.test(entry.name) && bytes <= MAX_TEXT ? fs.readFileSync(file, 'utf8') : null,
            bytes,
          },
        ];
      });
    return isDir(from) ? walk(from).slice(0, 500) : [];
  }

  /** Saves a plugin that was written in the app. The files stay, so it can be changed later. */
  save({ name, description, files }: OwnPlugin, before?: string): InstalledPlugin {
    const slug = slugify(name);
    if (!slug) throw new Error('Give the plugin a name with letters or numbers.');
    const taken = this.record(slug);
    if (taken && slug !== before) {
      throw new Error(`You already have a plugin called ${slug}. Choose another name.`);
    }
    const root = path.join(this.stageRoot, crypto.randomUUID());
    for (const file of files) {
      const target = path.resolve(root, file.path);
      if (!inside(root, target) || target === root) {
        throw new Error(`“${file.path}” is not a file name that works.`);
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.text);
    }
    const older = before ? this.record(before) : null;
    const patch = Number(older?.version.split('.')[2] ?? -1) + 1;
    fs.mkdirSync(path.join(root, '.claude-plugin'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.claude-plugin', 'plugin.json'),
      `${JSON.stringify({ name: slug, version: `1.0.${patch}`, description }, null, 2)}\n`
    );
    const plugin = preview(root, root);
    if (!plugin) throw new Error('Add at least one skill, for example skills/report/SKILL.md.');
    this.installOne({ root, source: '' }, plugin, true);
    if (before && before !== slug) this.remove(before);
    this.forgetDownloads();
    return this.record(slug)!;
  }

  list(): InstalledPlugin[] {
    return dirsIn(this.pluginsDir).flatMap((dir) => this.record(path.basename(dir)) ?? []);
  }

  remove(name: string): void {
    const plugin = this.list().find((entry) => entry.name === name);
    if (!plugin) return;
    for (const agent of plugin.agents) this.removeAgent(agent);
    fs.rmSync(path.join(this.pluginsDir, name), { recursive: true, force: true });
  }

  private removeAgent(title: string): void {
    fs.rmSync(path.join(this.configDir, 'agents', `${slugify(title)}.md`), { force: true });
  }
}
