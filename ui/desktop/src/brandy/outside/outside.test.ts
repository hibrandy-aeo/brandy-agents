import fs from 'node:fs';
import { connect, type Socket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Door, Refusal } from './door';
import { EditorPart, TerminalPart } from './parts';
import { recordFile } from './shared';

let dir: string;
let door: Door;
let locked = false;
const work = vi.fn(async (_client: number, action: string) => {
  if (action === 'fail') throw new Refusal('Not here.', 'late');
  return { action };
});
const onLeave = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  locked = false;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-'));
  door = new Door({
    configDir: dir,
    exe: '/app',
    version: '1.2.3',
    isLocked: () => locked,
    work,
    onLeave,
  });
});
afterEach(() => door.shut());

const record = () => JSON.parse(fs.readFileSync(recordFile(dir), 'utf8'));

async function enter(token: string) {
  const socket: Socket = connect(record().place);
  let text = '';
  socket.on('error', () => {});
  socket.on('data', (chunk) => (text += chunk));
  const over = new Promise<void>((resolve) => socket.on('close', () => resolve()));
  const send = (message: object) => socket.write(`${JSON.stringify(message)}\n`);
  send({ token, who: 'terminal' });
  const said = () =>
    text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  return { socket, send, said, over };
}

it('lets nobody in without the key of this start', async () => {
  await door.open();
  const { send, said, over } = await enter('0'.repeat(64));
  send({ id: 1, action: 'chats' });
  await over;
  expect(said()).toEqual([]);
  expect(work).not.toHaveBeenCalled();
});

it('answers, and says why something did not work', async () => {
  await door.open();
  const { send, said, socket, over } = await enter(record().token);
  send({ id: 1, action: 'chats' });
  send({ id: 2, action: 'fail' });
  await vi.waitFor(() => expect(said()).toHaveLength(3));
  expect(said()[0].welcome.version).toBe('1.2.3');
  expect(said()).toContainEqual({ id: 1, result: { action: 'chats' } });
  expect(said()).toContainEqual({ id: 2, error: 'Not here.', code: 'late' });
  socket.destroy();
  await over;
  await vi.waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
});

it('does and tells nothing while the app is locked', async () => {
  await door.open();
  const { send, said } = await enter(record().token);
  await vi.waitFor(() => expect(door.busy).toBe(true));
  locked = true;
  send({ id: 1, action: 'chats' });
  door.tell(1, { event: 'chat' });
  await vi.waitFor(() => expect(said()).toHaveLength(2));
  expect(said()[1].code).toBe('locked');
  expect(work).not.toHaveBeenCalled();
});

it('keeps the key for its user only, and drops it when it shuts', async () => {
  await door.open();
  if (process.platform !== 'win32') expect(fs.statSync(recordFile(dir)).mode & 0o777).toBe(0o600);
  door.shut();
  expect(record()).toEqual({ exe: '/app', version: '1.2.3' });
  door.forget();
  expect(fs.existsSync(recordFile(dir))).toBe(false);
});

it.skipIf(process.platform === 'win32')(
  'adds the command and takes only its own away',
  async () => {
    const folder = path.join(dir, 'command');
    const part = new TerminalPart(folder, 'linux', dir);
    expect((await part.state()).can).toBe(false);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'brandy'), '');
    expect((await part.state()).step).toBe('missing');
    await part.install();
    expect((await part.state()).step).toBe('installed');
    await part.remove();
    expect((await part.state()).step).toBe('missing');
    const other = path.join(dir, '.local', 'bin', 'brandy');
    fs.writeFileSync(other, 'of somebody else');
    await part.remove();
    expect(fs.existsSync(other)).toBe(true);
  }
);

it('tells whether VS Code has the extension, and an older one', async () => {
  const extensions = path.join(dir, 'extensions');
  const folder = path.join(dir, 'extension');
  fs.mkdirSync(extensions);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'package.json'), '{"version":"2.0.0"}');
  const has = (version: string) =>
    fs.writeFileSync(
      path.join(extensions, 'extensions.json'),
      JSON.stringify([{ identifier: { id: 'brandilite.brandy-agents' }, version }])
    );
  const editor = { name: 'VS Code', command: 'code', extensions };
  expect((await new EditorPart(folder, () => []).state()).can).toBe(false);
  const part = new EditorPart(folder, () => [editor]);
  expect((await part.state()).step).toBe('missing');
  has('1.0.0');
  expect((await part.state()).step).toBe('old');
  has('2.0.0');
  expect((await part.state()).step).toBe('installed');
});
