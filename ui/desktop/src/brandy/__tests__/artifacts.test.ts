import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { Artifacts } from '../artifacts';

it('keeps the files of a deleted chat, but not as those of the next one with its id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'artifacts-'));
  const notes = path.join(dir, 'brandy', 'artifacts');
  fs.mkdirSync(notes, { recursive: true });
  const made = path.join(dir, 'plan.pdf');
  fs.writeFileSync(made, '');
  for (const id of ['a', 'b']) {
    const note = { id, title: id, session: id, madeAt: 1, files: [{ path: made }] };
    fs.writeFileSync(path.join(notes, `${id}.json`), JSON.stringify(note));
  }
  const artifacts = new Artifacts(dir);
  artifacts.forgetChat('a');
  expect(artifacts.list().map(({ id, session }) => [id, session])).toEqual([
    ['a', null],
    ['b', 'b'],
  ]);
});
