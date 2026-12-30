import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestError } from '@agentclientprotocol/sdk/unstable';
import { isWaking, restQuiet, setTalking, wake, withRest, type GooseAgent } from '../rest';

vi.mock('../../toasts', () => ({ toastMissingTools: vi.fn() }));

const INFO = '_goose/unstable/session/info';
const TOOLS = '_goose/unstable/tools/list';
const now = () => 0;

/** Answers like the engine: a closed chat is not found until it is loaded again. */
function fakeEngine() {
  const closed = new Set<string>();
  const asked: [string, unknown][] = [];
  const working: Record<string, () => void> = {};
  const types: Record<string, string> = {};
  const runs: Record<string, string> = {};

  const request = vi.fn(async (method: string, params: { sessionId: string }) => {
    asked.push([method, params]);
    if (method === 'session/new') return { sessionId: 'new' };
    const { sessionId } = params;
    if (method === 'session/delete') return {};
    if (method === INFO) {
      const meta = { sessionType: types[sessionId], goose: { activeRunId: runs[sessionId] } };
      return { session: { cwd: `/work/${sessionId}`, _meta: meta } };
    }
    if (method === 'session/close') return void closed.add(sessionId);
    if (method === 'session/load') {
      await Promise.resolve();
      return (closed.delete(sessionId), {});
    }
    if (closed.has(sessionId)) throw new RequestError(-32002, 'Resource not found');
    if (method === 'session/prompt') {
      await new Promise<void>((resolve) => (working[sessionId] = resolve));
    }
    return { answered: sessionId };
  });
  const agent = withRest({ request, notify: vi.fn() } as unknown as GooseAgent);
  const say = (sessionId: string) => agent.request('session/prompt', { sessionId, prompt: [] });
  const load = (sessionId: string) =>
    agent.request('session/load', { sessionId, cwd: '/', mcpServers: [] });
  const methods = () => asked.map(([method]) => method);
  return { agent, say, load, asked, methods, closed, working, types, runs };
}

let engine: ReturnType<typeof fakeEngine>;

beforeEach(async () => {
  engine = fakeEngine();
  await restQuiet(now);
  engine = fakeEngine();
});

describe('chats that rest', () => {
  it('closes a chat only after it was quiet for long enough', async () => {
    await engine.load('a');
    expect(await restQuiet(() => 60_000)).toBe(0);
    expect(await restQuiet(now)).toBe(1);
    expect(engine.closed).toEqual(new Set(['a']));
    expect(await restQuiet(now)).toBe(0);
  });

  it('also knows a chat that was just made', async () => {
    await engine.agent.request('session/new', { cwd: '/', mcpServers: [] });
    expect(await restQuiet(now)).toBe(1);
  });

  it('never closes a chat that answers', async () => {
    const answer = engine.say('a');
    await vi.waitFor(() => expect(engine.working.a).toBeDefined());
    expect(await restQuiet(now)).toBe(0);
    engine.working.a();
    await answer;
    expect(await restQuiet(now)).toBe(1);
  });

  it('leaves a chat alone in which something else works', async () => {
    engine.runs.window = 'run-1';
    engine.types.automation = 'scheduled';
    await Promise.all([engine.load('window'), engine.load('automation')]);
    expect(await restQuiet(now)).toBe(0);
  });

  it('closes a finished automation once the user went on in it', async () => {
    engine.types.automation = 'scheduled';
    const answer = engine.say('automation');
    await vi.waitFor(() => expect(engine.working.automation).toBeDefined());
    engine.working.automation();
    await answer;
    expect(await restQuiet(now)).toBe(1);
  });

  it('leaves a spoken conversation alone', async () => {
    await engine.load('a');
    setTalking('a', true);
    expect(await restQuiet(now)).toBe(0);
    setTalking('a', false);
    expect(await restQuiet(now)).toBe(1);
  });
});

describe('chats that wake up', () => {
  it('wakes a chat when something is asked of it, and asks again', async () => {
    await engine.load('a');
    await restQuiet(now);
    engine.asked.length = 0;

    expect(await engine.agent.request(TOOLS, { sessionId: 'a' })).toEqual({ answered: 'a' });
    expect(engine.methods()).toEqual([TOOLS, INFO, 'session/load', TOOLS]);
    expect(engine.asked[2][1]).toEqual({
      sessionId: 'a',
      cwd: '/work/a',
      mcpServers: [],
      _meta: { replayTail: 1 },
    });
  });

  it('wakes it once for everything that is asked at the same time', async () => {
    await engine.load('a');
    await restQuiet(now);
    engine.asked.length = 0;

    const opening = wake('a');
    expect(isWaking('a')).toBe(true);
    const tools = engine.agent.request(TOOLS, { sessionId: 'a' });
    await Promise.all([opening, wake('a'), tools]);
    expect(isWaking('a')).toBe(false);
    expect(engine.methods()).toEqual([INFO, 'session/load', TOOLS]);
  });

  it('does not load a chat that is awake', async () => {
    await engine.load('a');
    engine.asked.length = 0;
    await wake('a');
    expect(engine.asked).toEqual([]);
  });

  it('says so when a chat is really gone', async () => {
    engine.closed.add('gone');
    await expect(engine.agent.request(TOOLS, { sessionId: 'gone' })).rejects.toThrow('not found');
    expect(engine.methods()).toEqual([TOOLS]);
  });

  it('answers in a new chat that got the id of a chat deleted while it rested', async () => {
    await engine.load('new');
    await restQuiet(now);
    await engine.agent.request('session/delete', { sessionId: 'new' });
    await engine.agent.request('session/new', { sessionId: '' });
    engine.asked.length = 0;

    const saying = engine.say('new');
    await vi.waitFor(() => engine.working.new());
    await expect(saying).resolves.toEqual({ answered: 'new' });
    expect(engine.methods()).toEqual(['session/prompt', INFO, 'session/load', 'session/prompt']);

    await engine.agent.request('session/delete', { sessionId: 'new' });
    await engine.agent.request('session/new', { sessionId: '' });
    engine.asked.length = 0;
    await wake('new');
    expect(engine.asked).toEqual([]);
  });

  it('leaves a chat closed that was closed for good', async () => {
    await engine.load('a');
    await engine.agent.request('session/close', { sessionId: 'a' });
    await expect(engine.agent.request(TOOLS, { sessionId: 'a' })).rejects.toThrow('not found');
  });
});
