import fs from 'node:fs';
import http, { type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CloudStandIn, CloudState } from '../api';
import { CLOUD, CloudRelay } from '../cloud';
import { CloudAccount } from '../cloudAccount';
import { read, reply, serve } from '../localServer';
import { OtherSkills } from '../otherSkills';

const LIST = '# Skills\n\nYou have these skills at your disposal.\n';

/** Plays Brandy Cloud. */
let cloud: http.Server;
let there: string;
let calls: { what: string; headers: IncomingHttpHeaders; body: Record<string, unknown> }[];
let approvals: [number, Record<string, unknown>, Record<string, string>?][];
let answers: ((res: ServerResponse) => void)[];
let plan: Record<string, unknown> | null;
let signedIn: boolean;
let opened: string[];

let root: string;
let ours: http.Server;
let port: number;
let account: CloudAccount;
let relay: CloudRelay;
let key: string;
let states: CloudState[];
let standIns: CloudStandIn[];

const refusal =
  (status: number, code: string, headers: Record<string, string> = {}) =>
  (res: ServerResponse) =>
    reply(res, status, { error: { message: `About ${code}.`, type: 'x', code } }, headers);
const words =
  (headers: Record<string, string> = {}) =>
  (res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', ...headers });
    res.end('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: [DONE]\n\n');
  };
const callsOf = (what: string) => calls.filter((call) => call.what === what);

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brandy-cloud-'));
  const skill = path.join(root, 'home', '.agents', 'skills', 'deploy');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: deploy\n---\n');
  calls = [];
  answers = [];
  opened = [];
  states = [];
  standIns = [];
  signedIn = true;
  approvals = [[200, { status: 'approved', access_token: 'brandy_1' }]];
  plan = {
    id: 'lite',
    name: 'Lite',
    used_percent: 12,
    resets_at: '2027-01-04T00:00:00Z',
    ending: false,
    parallel_requests: 2,
  };
  cloud = http.createServer(async (req, res) => {
    const text = (await read(req)).toString();
    calls.push({
      what: `${req.method} ${req.url}`,
      headers: req.headers,
      body: text ? JSON.parse(text) : {},
    });
    if (req.headers['x-brandy-app'] !== '0.5.1') return refusal(403, 'app_only')(res);
    if (req.url === '/v1/device/code') {
      return reply(res, 200, {
        device_code: 'secret-code',
        user_code: 'BCDF-GHJK',
        verification_uri: 'https://cloud.example/connect',
        verification_uri_complete: 'https://cloud.example/connect?code=BCDF-GHJK',
        expires_in: 600,
        interval: 0.01,
      });
    }
    if (req.url === '/v1/device/token') {
      const [status, body, headers] = approvals.shift() ?? [202, { status: 'pending' }];
      return reply(res, status, body, headers);
    }
    if (!signedIn || !req.headers.authorization?.startsWith('Bearer brandy_')) {
      return refusal(401, 'not_signed_in')(res);
    }
    if (req.url === '/v1/device') return reply(res, 200, {});
    if (req.url === '/v1/me') {
      return reply(res, 200, {
        email: 'someone@example.com',
        device_name: 'PC',
        plan,
        nearly_used: false,
        last_reply: null,
        plans_url: 'https://cloud.example/#plans',
        account_url: 'https://cloud.example/account',
      });
    }
    if (req.url === '/v1/models') {
      return reply(res, 200, {
        data: [
          {
            id: 'brandy-smart',
            label: 'Brandy Smart',
            description: 'Hard jobs',
            context_length: 9,
          },
          { id: 'brandy-fast', label: 'Brandy Fast', description: 'Daily jobs', context_length: 8 },
        ],
      });
    }
    (answers.shift() ?? words())(res);
  });
  await new Promise<void>((resolve) => cloud.listen(0, '127.0.0.1', resolve));
  there = `http://127.0.0.1:${(cloud.address() as AddressInfo).port}`;
  open();
  ({ server: ours, port } = await serve((req, res) => relay.answer(req, res)));
  key = relay.introduce(root, port).BRANDY_CLOUD_KEY;
});
afterEach(() => {
  ours.close();
  cloud.close();
  cloud.closeAllConnections();
  fs.rmSync(root, { recursive: true, force: true });
});

function open() {
  account = new CloudAccount(
    { base: there, version: '0.5.1', configDir: root, computer: 'PC' },
    fetch,
    (page) => opened.push(page),
    (state) => states.push(state)
  );
  const skills = new OtherSkills(path.join(root, 'home'), [], root);
  relay = new CloudRelay(account, skills, (standIn) => standIns.push(standIn));
}

const file = () => path.join(root, 'cloud-sign-in.json');
const at = (place: string, init: globalThis.RequestInit = {}, withKey = key) =>
  fetch(`http://127.0.0.1:${port}/cloud/v1${place}`, {
    ...init,
    headers: { authorization: `Bearer ${withKey}`, 'agent-session-id': 'job-1' },
  });
const ask = async (body: Record<string, unknown> = {}, withKey = key) => {
  const answer = await at(
    '/chat/completions',
    { method: 'POST', body: JSON.stringify({ model: 'brandy-smart', messages: [], ...body }) },
    withKey
  );
  return { status: answer.status, text: await answer.text() };
};

it('connects with a code that the user compares in the browser', async () => {
  approvals.unshift(
    [202, { status: 'pending' }],
    [429, { error: { code: 'too_fast' } }, { 'retry-after': '0' }]
  );
  const state = await account.connect();
  expect(states[1]).toMatchObject({
    step: 'connecting',
    code: 'BCDF-GHJK',
    codePage: 'https://cloud.example/connect?code=BCDF-GHJK',
  });
  expect(opened).toEqual(['https://cloud.example/connect?code=BCDF-GHJK']);
  expect(callsOf('POST /v1/device/code')[0].body).toEqual({ device_name: 'PC' });
  expect(callsOf('POST /v1/device/token').map(({ body }) => body)).toEqual(
    Array(3).fill({ device_code: 'secret-code' })
  );
  expect(state).toEqual({
    step: 'in',
    code: '',
    codePage: '',
    email: 'someone@example.com',
    models: [
      { id: 'brandy-smart', name: 'Brandy Smart', about: 'Hard jobs', room: 9 },
      { id: 'brandy-fast', name: 'Brandy Fast', about: 'Daily jobs', room: 8 },
    ],
    plan: {
      name: 'Lite',
      used: 12,
      startsAgain: '2027-01-04T00:00:00Z',
      ending: false,
      sideBySide: 2,
    },
    plansPage: 'https://cloud.example/#plans',
    accountPage: 'https://cloud.example/account',
    problem: null,
  });
  if (process.platform !== 'win32') expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
  open();
  expect(account.state()).toEqual(state);
});

it.each([
  ['the user says no', 'denied', 'declined'],
  ['the code gets too old', 'expired', 'too-late'],
])('stays signed out when %s', async (_when, status, problem) => {
  approvals = [[400, { status }]];
  expect(await account.connect()).toMatchObject({ step: 'out', code: '', problem });
  expect(fs.existsSync(file())).toBe(false);
});

it('can be cancelled while the browser is open', async () => {
  approvals = [];
  const connecting = account.connect();
  await vi.waitFor(() => expect(opened).toHaveLength(1));
  account.cancel();
  expect(await connecting).toMatchObject({ step: 'out', code: '', problem: null });
});

it('says so when Brandy Cloud can’t be reached', async () => {
  cloud.close();
  cloud.closeAllConnections();
  expect(await account.connect()).toMatchObject({ step: 'out', problem: 'unreachable' });
});

it('sees a new plan, and keeps what it knew while there is no internet', async () => {
  plan = null;
  expect(await account.connect()).toMatchObject({ step: 'in', plan: null });
  plan = { name: 'Plus', used_percent: 0, resets_at: 'x', ending: false, parallel_requests: 3 };
  expect(await account.refresh()).toMatchObject({ plan: { name: 'Plus' } });
  cloud.close();
  cloud.closeAllConnections();
  expect(await account.refresh()).toMatchObject({ step: 'in', plan: { name: 'Plus' } });
});

it('forgets the sign-in here and there', async () => {
  await account.connect();
  expect(await account.signOut()).toBe(true);
  expect(callsOf('DELETE /v1/device')[0].headers.authorization).toBe('Bearer brandy_1');
  expect(account.state()).toMatchObject({ step: 'out', email: '', models: [], problem: null });
  expect(fs.existsSync(file())).toBe(false);
});

it('notices when the computer was disconnected on the website', async () => {
  await account.connect();
  signedIn = false;
  expect(await account.refresh()).toMatchObject({ step: 'out', problem: 'ended' });
  expect(fs.existsSync(file())).toBe(false);
});

it('only answers the engine of this app', async () => {
  await account.connect();
  expect((await ask({}, 'guess')).status).toBe(401);
  expect(callsOf('POST /v1/chat/completions')).toHaveLength(0);
});

it('tells the engine which models there are and how much they take in', async () => {
  expect((await at('/models')).status).toBe(401);
  await account.connect();
  expect((await (await at('/models')).json()).data).toEqual([
    { id: 'brandy-smart', object: 'model', meta: { n_ctx: 9 } },
    { id: 'brandy-fast', object: 'model', meta: { n_ctx: 8 } },
  ]);
  const service = JSON.parse(
    fs.readFileSync(path.join(root, 'custom_providers', `${CLOUD}.json`), 'utf8')
  );
  expect(service.base_url).toBe(`http://127.0.0.1:${port}/cloud/v1/chat/completions`);
});

it('passes a job on with its name, without the skills of other tools', async () => {
  await account.connect();
  const content = `${LIST}\n- deploy: Ships it.\n- plan: Plans.`;
  const { status, text } = await ask({ messages: [{ role: 'system', content }] });
  expect(status).toBe(200);
  expect(text).toContain('Hello');
  const [call] = callsOf('POST /v1/chat/completions');
  expect(call.headers).toMatchObject({
    authorization: 'Bearer brandy_1',
    'x-brandy-app': '0.5.1',
    'agent-session-id': 'job-1',
    'content-type': 'application/json',
  });
  expect(call.body.messages).toEqual([{ role: 'system', content: `${LIST}\n- plan: Plans.` }]);
});

it('waits for its turn when too many jobs ask at once', async () => {
  await account.connect();
  answers = [refusal(429, 'too_many_at_once', { 'retry-after': '0' }), words()];
  expect(await ask()).toMatchObject({ status: 200 });
  expect(callsOf('POST /v1/chat/completions')).toHaveLength(2);
});

it('says when another model answered', async () => {
  await account.connect();
  answers = [words({ 'x-brandy-model': 'brandy-fast', 'x-brandy-fallback': 'busy' }), words()];
  await ask();
  await ask();
  expect(standIns).toEqual([
    { session: 'job-1', asked: 'Brandy Smart', answered: 'Brandy Fast', why: 'busy' },
  ]);
});

it.each([
  [402, 'allowance_used', 401, 'About allowance_used. (Brandy Cloud: allowance_used)'],
  [402, 'no_plan', 401, 'About no_plan. (Brandy Cloud: no_plan)'],
  [403, 'account_paused', 401, 'About account_paused. (Brandy Cloud: account_paused)'],
  [503, 'service_paused', 503, 'About service_paused. (Brandy Cloud: service_paused)'],
])('gives the engine a %i %s as a %i', async (status, code, given, message) => {
  await account.connect();
  answers = [refusal(status, code)];
  const answer = await ask();
  expect(answer.status).toBe(given);
  expect(JSON.parse(answer.text).error.message).toBe(message);
});

it('lets the engine shorten a job that is too long', async () => {
  await account.connect();
  answers = [refusal(400, 'context_length_exceeded')];
  const answer = await ask();
  expect(answer.status).toBe(400);
  expect(JSON.parse(answer.text).error.code).toBe('context_length_exceeded');
});

it('signs out when the service no longer knows the sign-in', async () => {
  await account.connect();
  signedIn = false;
  expect((await ask()).text).toContain('(Brandy Cloud: not_signed_in)');
  expect(account.state()).toMatchObject({ step: 'out', problem: 'ended' });
});

it('looks at the plan again once the work is done, not after each step', async () => {
  await account.connect();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const before = callsOf('GET /v1/me').length;
    await ask();
    await ask();
    expect(callsOf('GET /v1/me')).toHaveLength(before);
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(callsOf('GET /v1/me')).toHaveLength(before + 1));
  } finally {
    vi.useRealTimers();
  }
});

it('looks at the plan at once when the service says that it is used up', async () => {
  await account.connect();
  const before = callsOf('GET /v1/me').length;
  answers = [refusal(402, 'allowance_used')];
  await ask();
  await vi.waitFor(() => expect(callsOf('GET /v1/me')).toHaveLength(before + 1));
});
