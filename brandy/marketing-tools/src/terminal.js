// One terminal of the side panel. The app talks to it in lines of JSON: { data } for what the user
// types and { size } for a new width, and gets { data } for what the programs in it print and
// { exit } at the end. Bun brings the terminal along, for Windows too.
import { StringDecoder } from 'node:string_decoder';
import { writeSync } from 'node:fs';
import { lines } from './chrome/host.js';

const LONGEST_LINE = 4 * 1024 * 1024;

/**
 * Waits here while the app is busy with what came before. So a program that prints without end
 * waits too, and nothing piles up in the memory.
 */
function sayAll(text) {
  let left = Buffer.from(text);
  while (left.length) {
    try {
      left = left.subarray(writeSync(1, left));
    } catch (error) {
      if (error.code !== 'EAGAIN') throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
}
const toApp = (message) => sayAll(`${JSON.stringify(message)}\n`);

export async function runTerminal(command, size, { input = process.stdin, say = toApp } = {}) {
  const [cols, rows] = size.split('x').map(Number);
  const text = new StringDecoder('utf8');
  const program = Bun.spawn(command, {
    env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
    terminal: { cols, rows, name: 'xterm-256color', data: (_terminal, bytes) => say({ data: text.write(Buffer.from(bytes)) }) },
  });
  const hear = lines((line) => {
    const { data, size: now } = JSON.parse(line);
    if (now) program.terminal.resize(...now);
    if (data) program.terminal.write(data);
  }, LONGEST_LINE);
  input.setEncoding('utf8');
  input.on('data', hear);
  // The app closed it. A shell takes no notice of a polite signal.
  input.on('end', () => program.kill('SIGKILL'));

  const exit = await program.exited;
  program.terminal.close();
  say({ exit });
  return exit;
}
