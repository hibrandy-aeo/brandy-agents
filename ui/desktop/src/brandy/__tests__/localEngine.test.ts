import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, LocalLive } from '../api';
import { LocalEngine } from '../localEngine';
import { LocalModels } from '../localModels';
import type { Memory } from '../modelRoom';
import { OtherSkills } from '../otherSkills';

/** Stands in for the model program: same start, same messages, same answers, and as hard to end. */
const PROGRAM = `#!${process.execPath}
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const after = (name) => args[args.indexOf(name) + 1];
if (args[0] === 'fit-params') {
  console.log('Host 1000 ' + (after('-m').includes('One') ? 3072 : 512) + ' 1024');
  process.exit(0);
}
fs.appendFileSync(process.env.STARTS, JSON.stringify(args) + '\\n');
if (process.env.CARD_FAILS && after('--device') !== 'none') process.exit(1);
process.stdin.on('end', () => process.exit(1)).resume();
process.on('SIGTERM', () => {});
const say = (state, payload) =>
  console.log('cmd_child_to_router:state:' + JSON.stringify({ state, payload }));
http.createServer((req, res) => {
  if (req.headers.authorization !== 'Bearer ' + process.env.LLAMA_API_KEY) return res.writeHead(401).end();
  let body = '';
  req.on('data', (part) => (body += part)).on('end', () => {
    const request = JSON.parse(body);
    if (process.env.ASKED) fs.appendFileSync(process.env.ASKED, req.url + ' ' + body + '\\n');
    const answer = (json) => res.setHeader('content-type', 'application/json').end(JSON.stringify(json));
    const text = (request.messages || []).map(({ content }) => content).join('');
    const words = (from) => from.split('').map((letter) => letter.charCodeAt(0));
    if (req.url === '/apply-template') return answer({ prompt: text });
    if (req.url === '/tokenize') return answer({ tokens: words(request.content) });
    if (req.url.startsWith('/slots/0?action=save')) fs.writeFileSync(path.join(after('--slot-save-path'), request.filename), 'read');
    if (req.url.startsWith('/slots/')) return answer({});
    if (body.includes('CRASH')) process.exit(3);
    if (!request.stream) return res.setHeader('content-type', 'application/json').end(body);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (event) => res.write('data: ' + JSON.stringify(event) + '\\n\\n');
    send({ prompt_progress: { total: 100, cache: 20, processed: 60 } });
    send({ prompt_progress: { total: 100, cache: 20, processed: 100 } });
    send({ choices: [{ delta: { content: 'Hello from ' + after('-a') } }] });
    if (body.includes('SLOW')) return;
    send({ choices: [], timings: { prompt_n: 80, prompt_per_second: 200.4, predicted_n: 40, predicted_per_second: 12.34 } });
    res.end('data: [DONE]\\n\\n');
  });
}).listen(Number(after('--port')), '127.0.0.1', () => {
  const stages = ['text_model', ...(args.includes('--mmproj') ? ['mmproj_model'] : [])];
  for (const current of stages) say('loading', { stages, current, value: 0.5 });
  if (process.env.NEVER_READY) return;
  say('ready', {
    meta: { n_ctx_train: 4096 },
    memory: { devices: [{ kind: 'device', model: 300 }, { kind: 'host', model: 100 }] },
  });
});
`;

const GB = 2 ** 30;
const CARD: Card = { id: 'Vulkan0', name: 'Card', memory: 8 * GB, free: 7 * GB, shared: false };

let root: string;
let models: LocalModels;
let engine: LocalEngine;
let address: string;
let key: string;
let seen: (LocalLive | null)[];
let memory: Memory;
let free: number;
let cards: Card[];

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-engine-'));
  process.env.STARTS = path.join(root, 'starts');
  const program = path.join(root, 'program.cjs');
  fs.writeFileSync(program, PROGRAM, { mode: 0o755 });
  for (const name of ['One', 'Two']) {
    const dir = path.join(root, 'models', `models--acme--${name}-GGUF`, 'snapshots', 'a');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${name}-Q4_K_M.gguf`), name === 'One' ? 'larger' : 'model');
  }
  models = new LocalModels(() => path.join(root, 'models'), path.join(root, 'config'));
  seen = [];
  free = 12 * GB;
  cards = [CARD];
  memory = {
    total: 16 * GB,
    free: () => free,
    inReach: () => free,
    restsAfter: () => 15 * 60_000,
    makeRoom: vi.fn(),
  };
  engine = new LocalEngine(
    models,
    async () => ({ files: [program], cards }),
    path.join(root, 'logs', 'local-model.log'),
    new OtherSkills(path.join(root, 'home'), [], path.join(root, 'config')),
    memory,
    (live) => seen.push(live)
  );
  const started = await engine.start();
  key = started.key;
  address = `http://127.0.0.1:${started.port}/v1`;
});
afterEach(async () => {
  await engine.sleep(ONE);
  await engine.sleep(TWO);
  engine.stop();
  delete process.env.CARD_FAILS;
  delete process.env.NEVER_READY;
  delete process.env.ASKED;
  fs.rmSync(root, { recursive: true, force: true });
});

const ONE = 'acme/One-GGUF:Q4_K_M';
const TWO = 'acme/Two-GGUF:Q4_K_M';
const starts = () =>
  fs
    .readFileSync(process.env.STARTS!, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as string[]);
const after = (args: string[], name: string) => args[args.indexOf(name) + 1];

const ask = (
  model: string,
  content: unknown = 'Hi',
  stream = true,
  signal?: globalThis.AbortSignal
) =>
  fetch(`${address}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { authorization: `Bearer ${key}`, 'agent-session-id': 'job-1' },
    body: JSON.stringify({ model, stream, messages: [{ role: 'user', content }] }),
  });

it('answers only to the app itself', async () => {
  expect((await fetch(`${address}/models`)).status).toBe(401);
});

it('lists the models with the room they have', async () => {
  models.saveSettings(ONE, { context: 8192, think: false, card: null });
  const headers = { authorization: `Bearer ${key}` };
  const { data } = await (await fetch(`${address}/models`, { headers })).json();
  expect(data).toHaveLength(2);
  expect(data).toContainEqual(expect.objectContaining({ id: ONE, meta: { n_ctx: 8192 } }));
});

it('starts a model, tells how far it is, and measures its speed', async () => {
  const text = await (await ask(ONE)).text();
  expect(text).toContain(`Hello from ${ONE}`);
  expect(text).toContain('[DONE]');
  expect(text).not.toContain('prompt_progress');
  expect(seen).toEqual([
    { session: 'job-1', model: ONE, doing: 'waking', share: 0, offCard: false },
    { session: 'job-1', model: ONE, doing: 'waking', share: 0.5, offCard: false },
    { session: 'job-1', model: ONE, doing: 'reading', share: 0.5, offCard: false },
    null,
    null,
  ]);
  expect(models.list(engine.awake()).find(({ id }) => id === ONE)).toMatchObject({
    awake: true,
    onCard: 0.75,
    speed: { reads: 200, writes: 12.3 },
  });
  expect(models.limitOf(ONE)).toBe(4096);
});

it('counts the part that looks at pictures into how far it is', async () => {
  const [{ parts, size }] = models.all().filter(({ id }) => id === ONE);
  fs.writeFileSync(path.join(path.dirname(parts[0]), 'mmproj-F16.gguf'), 'x'.repeat(size));
  await (await ask(ONE)).text();
  const shares = seen.flatMap((live) => (live?.doing === 'waking' ? [live.share] : []));
  expect(shares).toEqual([0, 0.25, 0.75]);
});

it('does not let the skills of other AI tools fill the model', async () => {
  const list = Array.from({ length: 400 }, (_, index) => {
    const dir = path.join(root, 'home', '.agents', 'skills', `other-${index}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: other-${index}\n---\n`);
    return `\n- other-${index}: ${'Use when. '.repeat(40)}`;
  });
  const start = '# Skills\n\nYou have these skills at your disposal. Load one when it can help:';
  const system = `${start}${list.join('')}\n- write-article: Writes.\n\nBe kind.`;
  const response = await fetch(`${address}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: ONE,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: 'hi\n- other-1: mine' },
      ],
    }),
  });
  const { messages } = await response.json();
  expect(messages).toEqual([
    { role: 'system', content: `${start}\n- write-article: Writes.\n\nBe kind.` },
    { role: 'user', content: 'hi\n- other-1: mine' },
  ]);
});

it('keeps a model in memory for the next step, and one model at a time', async () => {
  await (await ask(ONE)).text();
  await (await ask(ONE)).text();
  await Promise.all([ask(ONE), ask(TWO), ask(TWO)].map(async (one) => (await one).text()));
  expect(starts().map((args) => after(args, '-a'))).toEqual([ONE, TWO]);
  expect(engine.awake()?.id).toBe(TWO);
});

it('starts a model again when its settings changed', async () => {
  await (await ask(ONE)).text();
  models.saveSettings(ONE, { context: 2048, think: true, card: false });
  await (await ask(ONE)).text();
  const [first, second] = starts();
  expect([after(first, '--device'), after(first, '--reasoning')]).toEqual(['Vulkan0', 'off']);
  expect([after(second, '--device'), after(second, '-c')]).toEqual(['none', '2048']);
  expect(starts().map((args) => after(args, '--ctx-checkpoints'))).toEqual(['3', '16']);
  expect(second).not.toContain('--reasoning');
});

it('reads what all chats begin with once, also after a restart of the model', async () => {
  process.env.ASKED = path.join(root, 'asked');
  const chat = async (session: string, ...said: string[]) => {
    const messages = [
      { role: 'system', content: 'Be kind. '.repeat(400) },
      ...said.map((content) => ({ role: 'user', content })),
    ];
    const response = await fetch(`${address}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'agent-session-id': session },
      body: JSON.stringify({ model: ONE, stream: true, messages }),
    });
    expect(await response.text()).toContain('[DONE]');
    const asked = fs.readFileSync(process.env.ASKED!, 'utf8').trim().split('\n');
    fs.rmSync(process.env.ASKED!);
    return asked.map((line) => line.split(' ')[0].replace('/slots/0?action=', ''));
  };
  const start = ['/apply-template', '/apply-template', '/tokenize', '/tokenize'];
  const answer = '/v1/chat/completions';
  expect(await chat('a', 'Hi')).toEqual([...start, '/completion', 'save', answer]);
  expect(await chat('a', 'Hi', 'And?')).toEqual([answer]);
  expect(await chat('b', 'Hello')).toEqual(['/completion', 'restore', answer]);

  await engine.sleep(ONE);
  expect(await chat('c', 'Good morning')).toEqual([...start, 'restore', answer]);
});

const devices = () => starts().map((args) => after(args, '--device'));

it('uses the processor when the graphics card does not work, and says so', async () => {
  process.env.CARD_FAILS = '1';
  expect(await (await ask(ONE)).text()).toContain('Hello');
  expect(devices()).toEqual(['Vulkan0', 'none']);
  expect(engine.isOffCard(ONE)).toBe(true);
  expect(seen).toContainEqual(expect.objectContaining({ doing: 'reading', offCard: true }));
});

it('gives the graphics card a second chance, and another one when the user wants it', async () => {
  expect((await ask(ONE, 'CRASH')).status).toBe(503);
  expect((await ask(ONE, 'CRASH')).status).toBe(503);
  expect(await (await ask(ONE)).text()).toContain('Hello');
  expect(devices()).toEqual(['Vulkan0', 'Vulkan0', 'none']);
  expect(engine.isOffCard(ONE)).toBe(true);
  await engine.tryCard(ONE);
  expect(await (await ask(ONE)).text()).toContain('Hello');
  expect(devices()).toEqual(['Vulkan0', 'Vulkan0', 'none', 'Vulkan0']);
  expect(engine.isOffCard(ONE)).toBe(false);
});

const errorOf = async (response: Response) => (await response.json()).error.message as string;
const waking = () =>
  vi.waitFor(() => expect(seen).toContainEqual(expect.objectContaining({ share: 0.5 })));

describe('when memory is short', () => {
  beforeEach(() => (cards = []));

  it('does not start a model that does not fit, and names one that does', async () => {
    free = 4 * GB;
    const answer = await ask(ONE);
    expect(answer.status).toBe(400);
    expect(await errorOf(answer)).toBe(
      `One needs about 6.1 GB of free memory, and 4.0 GB is free now. (This computer: no_room, ${TWO})`
    );
    expect(memory.makeRoom).toHaveBeenCalled();
    expect(fs.existsSync(process.env.STARTS!)).toBe(false);
    expect(await (await ask(TWO)).text()).toContain('Hello');
  }, 10_000);

  it('starts it as soon as the rest of the app made room', async () => {
    free = 4 * GB;
    vi.mocked(memory.makeRoom).mockImplementation(() => void (free = 8 * GB));
    expect(await (await ask(ONE)).text()).toContain('Hello');
  });

  it('counts what goes to the graphics card', async () => {
    free = 2.2 * GB;
    cards = [CARD];
    expect(await (await ask(ONE)).text()).toContain('Hello');
  });

  it('keeps earlier chats only in what is left after everything else', async () => {
    free = 6.5 * GB;
    await (await ask(ONE)).text();
    free = 12 * GB;
    await (await ask(TWO)).text();
    const kept = starts().map((args) => Number(after(args, '--cache-ram')));
    expect(kept[0]).toBeLessThan(100);
    expect(kept[1]).toBe(1024);
  });

  it('does not try the processor when the model was stopped for the memory', async () => {
    cards = [CARD];
    process.env.NEVER_READY = '1';
    const answering = ask(ONE);
    await waking();
    free = GB / 2;
    expect(await errorOf(await answering)).toContain('(This computer: ran_low)');
    expect(devices()).toEqual(['Vulkan0']);
    expect(engine.isOffCard(ONE)).toBe(false);
  });

  it('stops a model that is at work before the computer stands still', async () => {
    const answer = await ask(ONE, 'SLOW');
    const reader = answer.body!.pipeThrough(new globalThis.TextDecoderStream()).getReader();
    await reader.read();
    free = GB / 2;
    let rest = '';
    for (let part = await reader.read(); !part.done; part = await reader.read()) rest += part.value;
    expect(rest).toContain('(This computer: ran_low)');
    expect(rest).not.toContain('[DONE]');
    expect(engine.awake()).toBeUndefined();
  });
});

it('ends the start of a model when the user presses Stop', async () => {
  process.env.NEVER_READY = '1';
  const stop = new AbortController();
  const answering = ask(ONE, 'Hi', true, stop.signal);
  await waking();
  stop.abort();
  await expect(answering).rejects.toThrow();
  delete process.env.NEVER_READY;
  expect(await (await ask(TWO)).text()).toContain(`Hello from ${TWO}`);
});

it('says in words what a model without eyes cannot see', async () => {
  const picture = [
    { type: 'text', text: 'Look' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } },
  ];
  const { messages } = await (await ask(ONE, picture, false)).json();
  expect(messages[0].content[0]).toEqual({ type: 'text', text: 'Look' });
  expect(messages[0].content[1].text).toContain('cannot look at pictures');
});

it('explains when a model is gone', async () => {
  const answer = await ask('acme/Gone-GGUF:Q4_K_M');
  expect(answer.status).toBe(400);
  expect((await answer.json()).error.message).toContain('is not on this computer');
});

it('gives back the memory when asked to, but never before the answer is there', async () => {
  const answering = ask(ONE);
  await vi.waitFor(() => expect(seen).not.toEqual([]));
  await engine.rest();
  expect(await (await answering).text()).toContain(`Hello from ${ONE}`);
  await vi.waitFor(async () => {
    await engine.rest();
    expect(engine.awake()).toBeUndefined();
  });
});
