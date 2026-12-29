import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';

const MAIN = path.join(import.meta.dirname, '../src/main.js');
const skip = (process.platform === 'win32' || spawnSync('bun', ['--version']).status !== 0) && 'needs Bun and a Unix shell';

function open(command, size = '80x24') {
  const program = spawn('bun', [MAIN, 'terminal', size, ...command], { stdio: ['pipe', 'pipe', 'inherit'] });
  const out = readline.createInterface({ input: program.stdout });
  let text = '';
  let total = 0;
  let exit;
  const waiting = new Set();
  out.on('line', (line) => {
    const message = JSON.parse(line);
    total += message.data?.length ?? 0;
    text = (text + (message.data ?? '')).slice(-40_000);
    if ('exit' in message) exit = message.exit;
    for (const look of waiting) look();
  });
  return {
    program,
    send: (message) => program.stdin.write(`${JSON.stringify(message)}\n`),
    until: (done) =>
      new Promise((resolve) => {
        const look = () => done(text, exit, total) && (waiting.delete(look), resolve(text));
        waiting.add(look);
        look();
      }),
    exit: () => exit,
    text: () => text,
  };
}

test('a terminal runs commands, takes a new width and says how it ended', { skip }, async () => {
  const terminal = open(['/bin/sh']);
  terminal.send({ data: 'stty size; echo "ü-$((40+2))"\r' });
  await terminal.until((text) => /24 80/.test(text) && /ü-42/.test(text));
  terminal.send({ size: [55, 10] });
  terminal.send({ data: 'stty size\r' });
  await terminal.until((text) => /10 55/.test(text));
  terminal.send({ data: 'exit 3\r' });
  await terminal.until((_, exit) => exit !== undefined);
  assert.equal(terminal.exit(), 3);
});

test('the last words of a short command arrive', { skip }, async () => {
  const terminal = open(['/bin/sh', '-c', 'seq 1 5000; echo the-end']);
  await terminal.until((_, exit) => exit !== undefined);
  assert.match(terminal.text(), /4999\r\n5000\r\nthe-end/);
});

test('a program that prints without end waits for the app and can be stopped', { skip }, async () => {
  const terminal = open(['/bin/sh']);
  terminal.program.stdout.pause();
  terminal.send({ data: 'yes brandy\r' });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  terminal.program.stdout.resume();
  await terminal.until((_text, _exit, total) => total > 200_000);
  terminal.send({ data: '\x03' });
  terminal.send({ data: 'echo stopped-$((1+1))\r' });
  await terminal.until((text) => /stopped-2/.test(text));
  // The app closes.
  const gone = new Promise((resolve) => terminal.program.on('exit', resolve));
  terminal.program.stdin.end();
  await gone;
});
