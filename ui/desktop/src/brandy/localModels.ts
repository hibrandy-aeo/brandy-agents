/**
 * The models in the models folder, which has the layout that other AI programs use too:
 * models--maker--name/snapshots/version/file.gguf
 */
import fs from 'node:fs';
import path from 'node:path';
import type { LocalModel, LocalModelSettings, ModelSpeed } from './api';

interface Kept extends Partial<LocalModelSettings> {
  speed?: ModelSpeed;
  /** The most it can keep in mind, once it ran here. */
  limit?: number;
}

export interface ModelFiles {
  id: string;
  repo: string;
  file: string;
  /** Every part of the model. The first one is the one to open. */
  parts: string[];
  /** The part that lets it look at pictures. */
  eyes?: string;
  size: number;
}

const GGUF = /\.gguf$/i;
const SHARD = /-(\d{5})-of-(\d{5})$/;
export const EYES = /(^|[-_.])mmproj([-_.]|$)/i;
const HELPER = /(^|[-_.])(mtp|dflash|eagle3?|imatrix)([-_.]|$)/i;
const QUANT = /^(I?Q|TQ|MXFP)\d|^B?F(16|32)$/i;

/** Read the way the engine reads it, because the engine checks the names of local models. */
export function quantOf(file: string): string {
  const stem = path.posix.basename(file).replace(GGUF, '').replace(SHARD, '');
  for (const word of stem.split(/[-.]/).reverse()) {
    const parts = word.split('_');
    const at = parts.findIndex((_, index) => QUANT.test(parts.slice(index).join('_')));
    if (at >= 0) return parts.slice(at).join('_').toUpperCase();
  }
  return stem.match(/[-.]([Qq][^-.]*)$/)?.[1] ?? 'unknown';
}

export const modelId = (repo: string, file: string) => `${repo}:${quantOf(file)}`;

function filesUnder(dir: string, inside = ''): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(path.join(dir, inside), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const name = path.posix.join(inside, entry.name);
    return entry.isDirectory() ? filesUnder(dir, name) : [name];
  });
}

const sizeOf = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;

/** The smaller ones lose little, and they leave more room for the model itself. */
const bestEyes = (files: string[]) =>
  files.sort((a, b) => sizeOf(a) - sizeOf(b)).find((file) => sizeOf(file) > 0);

function modelsIn(repo: string, snapshot: string): ModelFiles[] {
  const files = filesUnder(snapshot).filter((file) => GGUF.test(file));
  const real = (file: string) => path.join(snapshot, ...file.split('/'));
  const eyes = bestEyes(files.filter((file) => EYES.test(path.basename(file))).map(real));
  return files.flatMap((file) => {
    const name = path.posix.basename(file).replace(GGUF, '');
    if (EYES.test(name) || HELPER.test(file.replace(GGUF, ''))) return [];
    const shard = name.match(SHARD);
    if (shard && Number(shard[1]) !== 1) return [];
    const parts = shard
      ? Array.from({ length: Number(shard[2]) }, (_, index) =>
          real(file.replace(/-\d{5}-of-/, `-${String(index + 1).padStart(5, '0')}-of-`))
        )
      : [real(file)];
    const sizes = parts.map(sizeOf);
    if (sizes.includes(0)) return [];
    const size = sizes.reduce((sum, one) => sum + one, 0);
    return [{ id: modelId(repo, file), repo, file, parts, eyes, size }];
  });
}

export class LocalModels {
  constructor(
    private readonly modelsDir: () => string,
    private readonly configDir: string
  ) {}

  all(): ModelFiles[] {
    const dir = this.modelsDir();
    const found = new Map<string, ModelFiles>();
    for (const folder of filesFirst(dir)) {
      const [maker, ...name] = folder.slice('models--'.length).split('--');
      const snapshots = path.join(dir, folder, 'snapshots');
      for (const version of filesFirst(snapshots, '')) {
        for (const model of modelsIn(`${maker}/${name.join('--')}`, path.join(snapshots, version)))
          if (!found.has(model.id)) found.set(model.id, model);
      }
    }
    return [...found.values()];
  }

  find(id: string): ModelFiles | undefined {
    return this.all().find((model) => model.id === id);
  }

  list(
    awake?: { id: string; onCard: number },
    isOffCard: (id: string) => boolean = () => false
  ): LocalModel[] {
    const kept = this.kept();
    return this.all().map(({ id, repo, file, size, eyes }) => ({
      id,
      repo,
      file,
      size,
      seesPictures: !!eyes,
      awake: awake?.id === id,
      ...(awake?.id === id && { onCard: awake.onCard }),
      offCard: isOffCard(id),
      ...(kept[id]?.speed && { speed: kept[id].speed }),
    }));
  }

  private folderOf = ({ repo }: ModelFiles) =>
    path.join(this.modelsDir(), `models--${repo.replace(/\//g, '--')}`);

  /** For what the model made of the words that all chats begin with. */
  startsOf = (model: ModelFiles) => path.join(this.folderOf(model), 'starts');

  /** They hold the instructions of the user, so they go when anything of the user goes. */
  forgetStarts(): void {
    for (const model of this.all()) {
      fs.rmSync(this.startsOf(model), { recursive: true, force: true });
    }
  }

  /** Also deletes what only this model needs. Other models of the same maker stay. */
  remove(id: string): void {
    const model = this.find(id);
    if (!model) return;
    const folder = this.folderOf(model);
    if (this.all().every((other) => other.repo !== model.repo || other.id === id)) {
      fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } else {
      for (const part of model.parts) {
        const { ino } = fs.statSync(part);
        for (const blob of filesUnder(path.join(folder, 'blobs'))) {
          const file = path.join(folder, 'blobs', blob);
          if (fs.statSync(file).ino === ino) fs.rmSync(file);
        }
        fs.rmSync(part, { force: true });
      }
      fs.rmSync(this.startsOf(model), { recursive: true, force: true });
    }
    this.keep(id, null);
  }

  /** Gives the names of the ones that could not be deleted. */
  removeAll(): string[] {
    const left = this.all().flatMap(({ id }) => {
      try {
        this.remove(id);
        return [];
      } catch {
        return [id];
      }
    });
    if (left.length === 0) fs.rmSync(this.file(), { force: true });
    return left;
  }

  settings(id: string): LocalModelSettings {
    const { context = null, think = false, card = null } = this.kept()[id] ?? {};
    return { context, think, card };
  }

  saveSettings(id: string, settings: LocalModelSettings): void {
    this.keep(id, settings);
  }

  limitOf(id: string): number {
    return this.kept()[id]?.limit ?? Infinity;
  }

  learn(id: string, facts: { speed?: ModelSpeed; limit?: number }): void {
    this.keep(id, facts);
  }

  private file(): string {
    return path.join(this.configDir, 'brandy', 'local-models.json');
  }

  private kept(): Record<string, Kept> {
    try {
      return JSON.parse(fs.readFileSync(this.file(), 'utf8')) as Record<string, Kept>;
    } catch {
      return {};
    }
  }

  private keep(id: string, change: Partial<Kept> | null): void {
    const { [id]: before, ...others } = this.kept();
    const next = change ? { ...others, [id]: { ...before, ...change } } : others;
    fs.mkdirSync(path.dirname(this.file()), { recursive: true });
    fs.writeFileSync(`${this.file()}.tmp`, JSON.stringify(next, null, 2));
    fs.renameSync(`${this.file()}.tmp`, this.file());
  }
}

/** The newest first, so that a model that came again wins over its older version. */
function filesFirst(dir: string, start = 'models--'): string[] {
  try {
    const changed = (name: string) => fs.statSync(path.join(dir, name)).mtimeMs;
    return fs
      .readdirSync(dir)
      .filter((name) => name.startsWith(start))
      .sort((a, b) => changed(b) - changed(a));
  } catch {
    return [];
  }
}
