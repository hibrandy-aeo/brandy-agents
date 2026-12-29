import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalModels, quantOf } from '../localModels';
import { parseCards } from '../localPrograms';

let root: string;
let models: LocalModels;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-models-'));
  models = new LocalModels(() => path.join(root, 'models'), path.join(root, 'config'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** A blob and a hard link to it, which is how the app keeps its downloads. */
function put(repo: string, file: string, size = 10, version = 'a') {
  const folder = path.join(root, 'models', `models--${repo.replace('/', '--')}`);
  const blob = path.join(folder, 'blobs', `${version}-${file.replace(/\//g, '-')}`);
  const link = path.join(folder, 'snapshots', version, file);
  fs.mkdirSync(path.dirname(blob), { recursive: true });
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.writeFileSync(blob, Buffer.alloc(size));
  fs.linkSync(blob, link);
  return { blob, link };
}

describe('names of models', () => {
  it.each([
    ['Qwen3.5-9B-Q4_K_M.gguf', 'Q4_K_M'],
    ['UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf', 'Q4_K_M'],
    ['gemma-4-12B-it-qat-UD-Q4_K_XL.gguf', 'Q4_K_XL'],
    ['Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf', 'Q4_K'],
    ['Ternary-Bonsai-2.5-27B-Q2_0.gguf', 'Q2_0'],
    ['Ternary-Bonsai-2.5-27B-PTQ1_0.gguf', 'unknown'],
  ])('%s is read as %s', (file, quant) => expect(quantOf(file)).toBe(quant));
});

describe('the models folder', () => {
  it('lists a model with its pictures file, without the helper files', () => {
    put('acme/Tiny-GGUF', 'Tiny-Q4_K_M.gguf', 40);
    put('acme/Tiny-GGUF', 'mmproj-F16.gguf', 5);
    put('acme/Tiny-GGUF', 'MTP/Tiny-Q4_K_M-MTP.gguf', 5);
    expect(models.list()).toEqual([
      {
        id: 'acme/Tiny-GGUF:Q4_K_M',
        repo: 'acme/Tiny-GGUF',
        file: 'Tiny-Q4_K_M.gguf',
        size: 40,
        seesPictures: true,
        awake: false,
        offCard: false,
      },
    ]);
  });

  it('shows a model in parts only once every part is there', () => {
    put('acme/Big-GGUF', 'Q4_K_M/Big-Q4_K_M-00001-of-00002.gguf', 30);
    expect(models.all()).toEqual([]);
    put('acme/Big-GGUF', 'Q4_K_M/Big-Q4_K_M-00002-of-00002.gguf', 20);
    expect(models.all()).toMatchObject([{ id: 'acme/Big-GGUF:Q4_K_M', size: 50 }]);
  });

  it('deletes one model of a maker and keeps the other', () => {
    const gone = put('acme/Two-GGUF', 'Two-Q4_K_M.gguf');
    const stays = put('acme/Two-GGUF', 'Two-Q8_0.gguf');
    models.remove('acme/Two-GGUF:Q4_K_M');
    expect([gone.blob, gone.link, stays.blob, stays.link].map(fs.existsSync)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    models.remove('acme/Two-GGUF:Q8_0');
    expect(fs.readdirSync(path.join(root, 'models'))).toEqual([]);
  });

  it('deletes what the models made of the instructions, and keeps the models', () => {
    const { blob } = put('acme/Tiny-GGUF', 'Tiny-Q4_K_M.gguf');
    const starts = models.startsOf(models.all()[0]);
    fs.mkdirSync(starts);
    models.forgetStarts();
    expect([starts, blob].map(fs.existsSync)).toEqual([false, true]);
  });

  it('remembers settings and speed, and forgets them with the model', () => {
    put('acme/Tiny-GGUF', 'Tiny-Q4_K_M.gguf');
    const id = 'acme/Tiny-GGUF:Q4_K_M';
    models.saveSettings(id, { context: 8192, think: true, card: null });
    models.learn(id, { speed: { reads: 100, writes: 9.5 } });
    expect(models.settings(id)).toEqual({ context: 8192, think: true, card: null });
    expect(models.list()[0].speed).toEqual({ reads: 100, writes: 9.5 });
    models.remove(id);
    expect(models.settings(id)).toEqual({ context: null, think: false, card: null });
  });
});

it('tells real graphics cards from chips that share memory', () => {
  const listing = `Available devices:
  Vulkan0: NVIDIA GeForce RTX 3050 (8256 MiB, 7274 MiB free)
  Vulkan1: AMD Radeon(TM) Graphics (7900 MiB, 7000 MiB free)
  Vulkan2: Intel(R) Arc(TM) A770 Graphics (16288 MiB, 16000 MiB free)
  Vulkan3: AMD Radeon RX 7800 XT (16368 MiB, 16000 MiB free)
  Vulkan4: Intel(R) UHD Graphics 770 (7900 MiB, 7000 MiB free)
`;
  expect(parseCards(listing).map(({ name, shared }) => [name, shared])).toEqual([
    ['NVIDIA GeForce RTX 3050', false],
    ['AMD Radeon Graphics', true],
    ['Intel Arc A770 Graphics', false],
    ['AMD Radeon RX 7800 XT', false],
    ['Intel UHD Graphics 770', true],
  ]);
  expect(parseCards('Available devices:\n  (none)\n')).toEqual([]);
});
