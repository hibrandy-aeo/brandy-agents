// All of our tool servers in one program for all chats, over HTTP on this computer. As programs of
// their own each of them costs about 45 MB, and every open chat has four or five.
// Needs BRANDY_CONFIG_DIR and BRANDY_TOOLS_KEY, takes BRANDY_TOOLS_PORT when it is free, and prints its port.
import { timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { buddyServer } from './buddy.js';
import { chromeServer } from './chrome/server.js';
import { installGuard } from './guard.js';
import { workingIn } from './here.js';
import { memoryServer } from './memory.js';
import { searchServer } from './search.js';
import { handle, LEAD, MARKETING } from './server.js';
import { threadsServer } from './team.js';

const LARGEST = 5_000_000;
/** Claude Code gives up on a server that has not begun to answer after a minute. */
const BEGIN_ANSWER_MS = 5000;
const SIGN_OF_LIFE_MS = 15_000;
/** Closing a line that rests makes the next call on it fail. The chats close theirs themselves. */
const LINE_RESTS_MS = 60 * 60_000;

function serversOf(configDir) {
  const chrome = chromeServer(configDir);
  const memories = new Map();
  return {
    marketing: () => MARKETING,
    lead: () => LEAD,
    chrome: () => chrome,
    search: () => searchServer(configDir),
    threads: () => threadsServer(configDir),
    buddy: () => buddyServer(configDir),
    memory(folder, begins) {
      // A chat keeps what it was told at its start, and a new one begins with what is known by now.
      if (begins || !memories.has(folder)) memories.set(folder, memoryServer(configDir, folder));
      return memories.get(folder);
    },
  };
}

async function read(req) {
  let text = '';
  for await (const part of req.setEncoding('utf8')) {
    text += part;
    if (text.length > LARGEST) throw new Error('Too large');
  }
  return JSON.parse(text);
}

const say = (res, status, body) => {
  res.writeHead(status, body && { 'content-type': 'application/json' });
  res.end(body && JSON.stringify(body));
};

/** Some tools take minutes, and those that ask the user wait as long as the user does. */
async function answer(res, working, patience) {
  let life;
  const begin = setTimeout(() => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const beat = () => res.write(': still working\n\n');
    beat();
    life = setInterval(beat, SIGN_OF_LIFE_MS);
  }, patience);
  const reply = await working;
  clearTimeout(begin);
  clearInterval(life);
  if (res.headersSent) res.end(`event: message\ndata: ${JSON.stringify(reply)}\n\n`);
  else say(res, reply ? 200 : 202, reply);
}

export function sharedServer({ configDir, key, patience = BEGIN_ANSWER_MS }) {
  const wanted = Buffer.from(`Bearer ${key}`);
  const allowed = ({ headers }) => {
    const given = Buffer.from(String(headers.authorization ?? ''));
    // A web page can send requests to this computer, but not without saying where it comes from.
    return !headers.origin && given.length === wanted.length && timingSafeEqual(given, wanted);
  };
  const servers = serversOf(configDir);

  const server = http.createServer(async (req, res) => {
    if (!allowed(req)) return say(res, 401);
    const { pathname, searchParams } = new URL(req.url, 'http://here');
    const name = pathname.slice(1);
    if (!Object.hasOwn(servers, name)) return say(res, 404);
    if (req.method !== 'POST') return say(res, 405);
    let message;
    try {
      message = await read(req);
    } catch {
      return say(res, 400);
    }
    // The engine says the folder with each call, but not at the start. Claude Code never does.
    const folder = message.params?._meta?.['agent-working-dir'] || searchParams.get('folder') || '';
    const place = { folder, jobFile: searchParams.get('job_file') };
    const begins = message.method === 'initialize';
    const working = workingIn(place, () => handle(message, servers[name](folder, begins))).catch((error) => ({
      jsonrpc: '2.0',
      id: message.id ?? null,
      error: { code: -32603, message: String(error?.message || error) },
    }));
    await answer(res, working, patience);
  });
  server.keepAliveTimeout = LINE_RESTS_MS;
  return server;
}

export function runShared({ BRANDY_CONFIG_DIR: configDir, BRANDY_TOOLS_KEY: key, BRANDY_TOOLS_PORT: port }) {
  if (!key) throw new Error('BRANDY_TOOLS_KEY is missing');
  installGuard();
  // What goes wrong in one chat must not take the tools of the others with it.
  for (const event of ['uncaughtException', 'unhandledRejection']) {
    process.on(event, (error) => process.stderr.write(`${error?.stack ?? error}\n`));
  }
  const server = sharedServer({ configDir, key });
  server.on('error', () => process.exit(1));
  server.listen(Number(port) || 0, '127.0.0.1', () => process.stdout.write(`${server.address().port}\n`));
  // Goes when the app goes.
  for (const sign of ['end', 'close']) process.stdin.on(sign, () => process.exit(0));
  process.stdin.resume();
}
