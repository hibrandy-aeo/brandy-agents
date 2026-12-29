import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Requests } from './requests';

let config: string;
let requests: Requests;
const file = (name: string) => path.join(config, 'brandy', 'requests', name);
const leave = (id: string, until = Date.now() + 1000) => {
  fs.mkdirSync(path.dirname(file(id)), { recursive: true });
  fs.writeFileSync(
    file(`${id}.json`),
    JSON.stringify({ id, session: 's1', tool: 'start_thread', args: { title: 'Plan' }, until })
  );
};

beforeEach(() => {
  config = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-requests-'));
  requests = new Requests(config);
});
afterEach(() => fs.rmSync(config, { recursive: true, force: true }));

describe('requests of an agent', () => {
  it('hands each one out once', () => {
    leave('a');
    expect(requests.look()).toMatchObject([{ id: 'a', session: 's1', args: { title: 'Plan' } }]);
    expect(requests.look()).toEqual([]);
  });

  it('leaves out one that nobody waits for any more', () => {
    leave('late', Date.now() - 1);
    expect(requests.look()).toEqual([]);
    expect(fs.existsSync(file('late.json'))).toBe(false);
  });

  it('puts the answer beside the request', () => {
    leave('a');
    requests.answer('a', { text: 'Started.', show: { brandyThread: { id: 't1' } } });
    expect(JSON.parse(fs.readFileSync(file('a.answer'), 'utf8'))).toEqual({
      text: 'Started.',
      show: { brandyThread: { id: 't1' } },
    });
  });

  it('answers only what was asked', () => {
    leave('a');
    requests.answer('b', { text: '' });
    requests.answer('../../a', { text: '' });
    expect(fs.readdirSync(path.dirname(file('a')))).toEqual(['a.json']);
  });
});
