import fs from 'node:fs';
import http, { type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { read, serve } from '../localServer';
import { OnlineServices } from '../onlineServices';
import { OtherSkills } from '../otherSkills';

const LIST = '# Skills\n\nYou have these skills at your disposal.\n';

let root: string;
let real: http.Server;
let ours: http.Server;
let port: number;
let services: OnlineServices;
let seen: { url: string; headers: IncomingHttpHeaders; body: Buffer }[];
let answer: (res: ServerResponse) => void;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-online-'));
  const skill = path.join(root, 'home', '.agents', 'skills', 'deploy');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: deploy\n---\n');
  seen = [];
  answer = (res) => res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  real = http.createServer(async (req, res) => {
    seen.push({ url: req.url!, headers: req.headers, body: await read(req) });
    answer(res);
  });
  await new Promise<void>((resolve) => real.listen(0, '127.0.0.1', resolve));
  save('config.yaml', `ANTHROPIC_HOST: http://127.0.0.1:${(real.address() as AddressInfo).port}/`);
  services = new OnlineServices(
    root,
    new OtherSkills(path.join(root, 'home'), [], root),
    (url, init) => fetch(url, init)
  );
  ({ server: ours, port } = await serve((req, res) => services.answer(req, res)));
});
afterEach(() => {
  ours.close();
  real.close();
  real.closeAllConnections();
  fs.rmSync(root, { recursive: true, force: true });
});

const save = (file: string, text: string) => fs.writeFileSync(path.join(root, file), `${text}\n`);
const ask = (body: string | Buffer<ArrayBuffer>, type = 'application/json') =>
  fetch(`http://127.0.0.1:${port}/anthropic/v1/messages?beta=true`, {
    method: 'POST',
    headers: { 'content-type': type, 'x-api-key': 'secret' },
    body,
  });

it('sends the request on to the address the user has, without the skills of other tools', async () => {
  const system = `${LIST}\n- deploy: Ships it.\n- friday-report: Use on Friday.`;
  const response = await ask(JSON.stringify({ system: [{ text: system }], max_tokens: 5 }));
  expect(await response.json()).toEqual({ ok: true });
  expect(seen[0].url).toBe('/v1/messages?beta=true');
  expect(seen[0].headers['x-api-key']).toBe('secret');
  expect(JSON.parse(seen[0].body.toString())).toEqual({
    system: [{ text: `${LIST}\n- friday-report: Use on Friday.` }],
    max_tokens: 5,
  });
});

it('does not touch what is not text', async () => {
  const sound = Buffer.from([0, 255, 254, 128, 10]);
  await ask(sound, 'audio/wav');
  expect(seen[0].body.equals(sound)).toBe(true);
});

it('hands a refusal on as it came', async () => {
  answer = (res) => res.writeHead(429, { 'retry-after': '7' }).end('Slow down');
  const response = await ask('{}');
  expect([response.status, response.headers.get('retry-after')]).toEqual([429, '7']);
  expect(await response.text()).toBe('Slow down');
});

it('hands on each piece when it comes, and breaks off when the service does', async () => {
  let piece: ServerResponse;
  answer = (res) => {
    piece = res;
    res.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: 1\n\n');
  };
  const reader = (await ask('{}')).body!.getReader();
  expect(Buffer.from((await reader.read()).value!).toString()).toBe('data: 1\n\n');
  piece!.destroy();
  await expect(reader.read()).rejects.toThrow();
});

it('stops the request when the engine stops waiting', async () => {
  let stopped: Promise<unknown>;
  answer = (res) => {
    stopped = new Promise((resolve) => res.on('close', resolve));
    res.writeHead(200).write('…');
  };
  await (await ask('{}')).body!.cancel();
  await stopped!;
});

it('looks unreachable when the service is', async () => {
  save('config.yaml', 'ANTHROPIC_HOST: http://127.0.0.1:1');
  await expect(ask('{}')).rejects.toThrow();
});

it('refuses a website that has made itself a name for this computer', async () => {
  const status = await new Promise((resolve) => {
    http
      .get({ host: '127.0.0.1', port, path: '/anthropic/', headers: { host: 'evil.example' } })
      .on('response', (res) => resolve(res.statusCode));
  });
  expect(status).toBe(403);
});

it('stands in the way of programs on this computer only when they are connected', () => {
  const names = () => Object.keys(services.env(9)).sort();
  const online = ['ANTHROPIC_HOST', 'GOOGLE_HOST', 'OPENAI_HOST', 'OPENROUTER_HOST', 'XAI_HOST'];
  expect(names()).toEqual(online);
  expect(services.env(9).XAI_HOST).toBe('http://127.0.0.1:9/xai');

  save('config.yaml', 'OLLAMA_HOST: "http://localhost:11434"\nLMSTUDIO_HOST: localhost');
  expect(names()).toEqual([...online, 'OLLAMA_HOST'].sort());
});

it('asks again the way the engine did when a service does not take the marks', async () => {
  const mark = { type: 'ephemeral' };
  const system = [{ text: 'All\n\nYou are now working as the SEO', cache_control: mark }];
  const asked = { system, tools: [{ name: 'a', cache_control: mark }], messages: [] };
  answer = (res) => res.writeHead(seen.length === 1 ? 400 : 200).end('{}');
  expect((await ask(JSON.stringify(asked))).status).toBe(200);
  const [first, second] = seen.map(({ body }) => JSON.parse(body.toString()));
  expect(first.system).toHaveLength(2);
  expect(second).toEqual(asked);
});

it('knows what the user has, which the engine then does not', () => {
  save('config.yaml', 'OPENAI_HOST: https://ai.example.com');
  expect(services.facts().openai).toEqual({
    setting: 'OPENAI_HOST',
    address: 'https://ai.example.com',
    connected: false,
  });
  expect(services.facts().google).toEqual({
    setting: 'GOOGLE_HOST',
    address: 'https://generativelanguage.googleapis.com',
    connected: true,
  });
});
