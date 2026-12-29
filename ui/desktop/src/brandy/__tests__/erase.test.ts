import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DataKind } from '../api';
import { applyRules, removeBrandNotes } from '../rules';
import { writeStore } from '../store';
import { carryOut, measureData, takeResult, writePlan, type Places } from '../erase';

const EVERYTHING: DataKind[] = ['memory', 'brands', 'jobs', 'made', 'keys', 'settings', 'models'];

/** One file of every sort that a used app has, and what it belongs to. */
const FILES: Record<string, DataKind | null> = {
  'agent/config/brandy/memory/a1.json': 'memory',
  'agent/config/brandy/profile.json': 'brands',
  'agent/config/brandy/brands.json': 'brands',
  'agent/config/brandy/instructions.json': 'brands',
  'agent/config/brandy/guardrails.json': 'brands',
  'agent/config/.goosehints': 'brands',
  'agent/config/brandy/runs.json': 'jobs',
  'agent/config/brandy/automations.json': 'jobs',
  'agent/config/brandy/guard-log.jsonl': 'jobs',
  'agent/data/sessions/sessions.db': 'jobs',
  'agent/data/schedule.json': 'jobs',
  'agent/data/scheduled_recipes/x.yaml': 'jobs',
  'agent/state/logs/llm_request.0.jsonl': 'jobs',
  'window/logs/main.log': 'jobs',
  'agent/config/brandy/workflows.json': 'made',
  'agent/config/agents/mine.md': 'made',
  'agent/config/skills/mine/SKILL.md': 'made',
  'agent/config/.brandy-seed.json': 'made',
  'agent/.agents/plugins/p/plugin.json': 'made',
  'agent/config/secrets.yaml': 'keys',
  'agent/config/config.yaml': 'keys',
  'agent/config/custom_providers/local.json': 'keys',
  'agent/config/chatgpt_codex/tokens.json': 'keys',
  'agent/config/a_new_sign_in/token.json': 'keys',
  'agent/config/brandy/connections.json': 'keys',
  'agent/config/brandy/memory.json': 'settings',
  'agent/config/brandy/background.json': 'settings',
  'agent/config/permission.yaml': 'settings',
  'agent/data/model_catalog/list.json': 'settings',
  'window/Partitions/browser/Network/Cookies': 'keys',
  'window/Partitions/goose/Preferences': 'settings',
  'window/settings.json': 'settings',
  'window/Local Storage/leveldb/1.log': 'settings',
  'agent/data/models/voice.gguf': 'models',
  'window/SingletonLock': null,
  'window/Crashpad/settings.dat': null,
};

let root: string;
let places: Places;
const at = (file: string) => path.join(root, file);
const remaining = (dir = root): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? remaining(full) : [path.relative(root, full)];
  });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'erase-'));
  places = { data: at('agent'), window: at('window') };
  for (const file of Object.keys(FILES)) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), '12345');
  }
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('delete my data', () => {
  it.each(EVERYTHING)('deletes %s and nothing else', (kind) => {
    writePlan(places, { kinds: [kind], uninstall: false });
    carryOut(places, () => []);

    const stay = Object.keys(FILES).filter((file) => FILES[file] !== kind);
    expect(remaining().sort()).toEqual([...stay, 'agent/deleted.json'].sort());
  });

  it('tells the size of each kind', () => {
    const of = (kind: DataKind) => Object.values(FILES).filter((one) => one === kind).length * 5;
    const sizes = measureData(places);
    for (const kind of EVERYTHING) expect(sizes[kind]).toBe(of(kind));
  });

  it('leaves nothing behind when everything goes, and never follows a link', () => {
    fs.mkdirSync(at('drive/Models/models--a--b'), { recursive: true });
    fs.writeFileSync(at('drive/Models/models--a--b/x.gguf'), 'x');
    fs.symlinkSync(at('drive/Models'), at('agent/models'), 'junction');
    writePlan(places, { kinds: EVERYTHING, uninstall: true });

    expect(carryOut(places, () => [])).toMatchObject({ uninstall: true, empty: true });
    expect(remaining().sort()).toEqual([
      'drive/Models/models--a--b/x.gguf',
      'window/Crashpad/settings.dat',
      'window/SingletonLock',
    ]);
  });

  it('remembers which drive the models are on until the models go too', () => {
    const note = 'agent/config/brandy/model-storage.json';
    fs.writeFileSync(at(note), '{}');
    writePlan(places, { kinds: ['settings'], uninstall: false });
    carryOut(places, () => []);
    expect(fs.existsSync(at(note))).toBe(true);

    writePlan(places, { kinds: ['settings', 'models'], uninstall: false });
    carryOut(places, () => {
      expect(fs.existsSync(at(note))).toBe(true);
      return [];
    });
    expect(fs.existsSync(at(note))).toBe(false);
  });

  it('works when the data folder is not inside the window folder, or is', () => {
    fs.renameSync(at('agent'), at('window/agent'));
    places = { data: at('window/agent'), window: at('window') };
    writePlan(places, { kinds: ['settings'], uninstall: false });
    carryOut(places, () => []);
    expect(fs.existsSync(at('window/agent/config/secrets.yaml'))).toBe(true);
    expect(fs.existsSync(at('window/settings.json'))).toBe(false);
  });

  it('does it once, and tells what could not be deleted once', () => {
    writePlan(places, { kinds: ['models'], uninstall: false });
    carryOut(places, () => ['a/b:Q4']);
    expect(carryOut(places, () => [])).toBeNull();
    expect(takeResult(places)).toEqual({ kinds: ['models'], left: ['a/b:Q4'] });
    expect(takeResult(places)).toBeNull();
  });

  it('deletes nothing when only the app is uninstalled', () => {
    writePlan(places, { kinds: [], uninstall: true });
    expect(carryOut(places, () => [])).toMatchObject({ uninstall: true, empty: false });
    expect(remaining().sort()).toEqual(Object.keys(FILES).sort());
  });
});

describe('what the app wrote into the folder of a brand', () => {
  it('goes with the brand, and the notes of the user stay', () => {
    const dirs = [at('Tea'), at('Bikes')];
    fs.mkdirSync(at('Tea'));
    fs.mkdirSync(at('Bikes'));
    fs.writeFileSync(at('Bikes/.goosehints'), 'My own note\n');
    const brands = dirs.map((dir, index) => ({
      id: `b${index}`,
      name: 'Fernleaf',
      website: 'fernleaf.example',
      dir,
    }));
    writeStore(at('agent/config'), 'brands', { current: 'b0', brands });
    applyRules(at('agent/config'));
    expect(fs.readFileSync(at('Bikes/.goosehints'), 'utf8')).toContain('Fernleaf');

    removeBrandNotes(at('agent/config'));
    expect(fs.existsSync(at('Tea/.goosehints'))).toBe(false);
    expect(fs.readFileSync(at('Bikes/.goosehints'), 'utf8')).toBe('My own note\n');
  });
});
