/**
 * Runs the models on this computer. The agents always talk to one address. Behind it, this
 * starts the program for the model they ask for and stops it when nobody needs it any more.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { modelName } from '../components/brandy/modelNames';
import type { Card, LocalLive } from './api';
import { leaner } from './leaner';
import type { LocalModels, ModelFiles } from './localModels';
import type { Programs } from './localPrograms';
import { read, refuse, reply, serve, whileListening } from './localServer';
import {
  dangerOf,
  eyesFitOnCard,
  measureWork,
  neededFor,
  reserveOf,
  type Memory,
} from './modelRoom';
import type { OtherSkills } from './otherSkills';
import { SharedStart, type Ask } from './sharedStart';

interface Running {
  id: string;
  /** What it was started with. Other settings need another start. */
  how: string;
  port: number;
  process: ChildProcess;
  ended: Promise<void>;
  /** Share of the model that fits on the graphics card, from 0 to 1. */
  onCard: number;
  users: number;
  /** On the processor, although there is a card for it. */
  offCard: boolean;
  /** It was ended to keep the computer going. */
  tooBig: boolean;
  start?: SharedStart;
  /** Words per second, from the last time it read a lot. */
  reads?: number;
  /** It answers one request at a time, and what comes before the answer belongs to it. */
  turn: Promise<unknown>;
}

interface ChatRequest {
  model: string;
  stream?: boolean;
  messages: { role: string; content?: string | { type: string; text?: string }[] | null }[];
}

interface Ready {
  meta?: { n_ctx_train?: number };
  memory?: { devices?: { kind: string; model: number }[] };
}

interface Reading {
  total: number;
  cache: number;
  processed: number;
}

interface ChatEvent {
  prompt_progress?: Reading;
  timings?: {
    prompt_n: number;
    prompt_per_second: number;
    predicted_n: number;
    predicted_per_second: number;
  };
}

const LOOK_EVERY = 15_000;
/** Loading fills the memory quickly, so this has to be quicker. */
const GUARD_EVERY = 500;
const LOOKS_IN_DANGER = 3;
const ROOM_COMES_IN = 5000;
/** A card can fail once for a reason that has nothing to do with it. */
const CHANCES_ON_CARD = 2;
/** Steps shorter than this say little about the speed. */
const ENOUGH = 16;
const ENOUGH_READ = 256;
const ENDS_IN = 3000;
const STATE = 'cmd_child_to_router:state:';
const NO_EYES =
  '[A picture was here. This model cannot look at pictures. Say so, and ask for a description.]';

const GB = 2 ** 30;
/** The most that one of them takes. */
const CHECKPOINT = 100 * 2 ** 20;
const inGb = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;

/** Not a fault of the model. The app knows it by the mark and helps the user to go on. */
class NoRoom extends Error {
  constructor(message: string, mark: string) {
    super(`${message} (This computer: ${mark})`);
  }
}

/** Long jobs need room, and room costs memory. */
export function contextFor(memory: number): number {
  if (memory >= 30 * GB) return 65536;
  return memory >= 14 * GB ? 32768 : 16384;
}

const readEvent = (event: string) => JSON.parse(event.replace(/^data: /, '')) as ChatEvent;

/** How far the model is with what it did not know yet. */
interface Loading {
  /** The parts of the model, in the order they are loaded, and the one it is at. */
  stages: string[];
  current: string;
  value: number;
}

/** Each part counts by its size, because the program begins again at zero for the next one. */
function loadedOf({ stages, current, value }: Loading, model: ModelFiles): number {
  const eyes = model.eyes ? fs.statSync(model.eyes).size : 0;
  const sizeOf = (stage: string) => (stage === 'text_model' ? model.size : eyes);
  const sum = (some: string[]) => some.reduce((total, stage) => total + sizeOf(stage), 0);
  const before = stages.slice(0, stages.indexOf(current));
  return (sum(before) + value * sizeOf(current)) / sum(stages);
}

const shareOf = ({ total, cache, processed }: Reading) =>
  total > cache ? (processed - cache) / (total - cache) : 1;

/** Each with the empty line that ends it. What comes after the last one is passed on as it is. */
async function* eventsOf(stream: IncomingMessage): AsyncGenerator<string> {
  stream.setEncoding('utf8');
  let rest = '';
  for await (const chunk of stream) {
    const events = (rest + chunk).split('\n\n');
    rest = events.pop()!;
    for (const event of events) yield `${event}\n\n`;
  }
  if (rest) yield rest;
}

const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time));

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = http.createServer().on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

function withoutPictures(request: ChatRequest): ChatRequest {
  const messages = request.messages.map((message) =>
    Array.isArray(message.content)
      ? {
          ...message,
          content: message.content.map((part) =>
            part.type === 'text' ? part : { type: 'text', text: NO_EYES }
          ),
        }
      : message
  );
  return { ...request, messages };
}

export class LocalEngine {
  private readonly key = randomBytes(24).toString('hex');
  private server: http.Server | null = null;
  private running: Running | null = null;
  private turn: Promise<unknown> = Promise.resolve();
  private idle: ReturnType<typeof setTimeout> | undefined;
  private freed: (() => void) | null = null;
  /** How often the program of a model ended by itself on the graphics card. */
  private readonly failures = new Map<string, number>();
  private readonly work = new Map<string, number>();

  constructor(
    private readonly models: LocalModels,
    private readonly programs: () => Promise<Programs>,
    private readonly logFile: string,
    private readonly otherSkills: OtherSkills,
    private readonly memory: Memory,
    private readonly tell: (live: LocalLive | null) => void = () => {}
  ) {}

  async start(): Promise<{ port: number; key: string }> {
    const { server, port } = await serve((req, res) => this.answer(req, res));
    this.server = server;
    return { port, key: this.key };
  }

  awake(): { id: string; onCard: number } | undefined {
    return this.running ? { id: this.running.id, onCard: this.running.onCard } : undefined;
  }

  /** Takes a model out of memory once its last answer is done. */
  async sleep(id: string): Promise<void> {
    await this.inTurn(async () => {
      if (this.running?.id === id) await this.halt();
    });
  }

  /** Frees its memory now, unless it is answering. */
  async rest(): Promise<void> {
    if (this.running?.users === 0) await this.sleep(this.running.id);
  }

  private gaveUpOnCard = (id: string) => (this.failures.get(id) ?? 0) >= CHANCES_ON_CARD;

  /** Runs on the processor, which is slower, because it did not work on the graphics card. */
  isOffCard(id: string): boolean {
    return this.gaveUpOnCard(id) || (this.running?.id === id && this.running.offCard);
  }

  async tryCard(id: string): Promise<void> {
    this.failures.delete(id);
    await this.sleep(id);
  }

  private failedOnCard(id: string): void {
    this.failures.set(id, (this.failures.get(id) ?? 0) + 1);
  }

  /** For when the app closes. The program also ends by itself when the app is gone. */
  stop(): void {
    this.server?.close();
    this.running?.process.kill('SIGKILL');
  }

  private async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.headers.authorization !== `Bearer ${this.key}`) return refuse(res, 401, 'Not allowed');
    if (req.method === 'GET' && req.url === '/v1/models') {
      const data = this.models.all().map(({ id }) => ({
        id,
        object: 'model',
        owned_by: 'local',
        meta: { n_ctx: this.contextOf(id) },
      }));
      return reply(res, 200, { object: 'list', data });
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') return this.chat(req, res);
    return refuse(res, 404, 'Not found');
  }

  private contextOf(id: string): number {
    const wanted = this.models.settings(id).context ?? contextFor(this.memory.total);
    return Math.min(wanted, this.models.limitOf(id));
  }

  private async chat(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const text = leaner(await this.otherSkills.leaveOut((await read(req)).toString('utf8')), {
      browserLater: true,
    });
    const request = JSON.parse(text) as ChatRequest;
    const session = String(req.headers['agent-session-id'] ?? '');
    const model = this.models.find(request.model);
    if (!model) {
      return refuse(
        res,
        400,
        `${request.model} is not on this computer. Download it again, or choose another model.`
      );
    }
    const gone = whileListening(res);

    let running: Running;
    try {
      running = await this.borrow(model, session, gone);
    } catch (error) {
      this.tell(null);
      return refuse(res, 400, error instanceof Error ? error.message : String(error));
    }
    try {
      const readable = model.eyes ? request : withoutPictures(request);
      const answering = running.turn.then(async () => {
        gone.throwIfAborted();
        await this.prepare(running, readable, session, gone);
        await this.pass(running, readable, session, res, gone);
      });
      running.turn = answering.catch(() => {});
      await answering;
    } catch (error) {
      if (gone.aborted) return;
      // The line drops a moment before the program is gone. The next try must not meet it again.
      await Promise.race([running.ended, wait(ENDS_IN)]);
      const why = running.tooBig ? this.ranLow().message : `The model stopped. ${error}`;
      // Half an answer must not look like a whole one.
      if (res.headersSent) res.end(`data: ${JSON.stringify({ error: { message: why } })}\n\n`);
      else refuse(res, running.tooBig ? 400 : 503, why);
    } finally {
      this.tell(null);
      this.giveBack(running);
    }
  }

  private ask(
    running: Running,
    place: string,
    body: { stream?: boolean },
    gone: globalThis.AbortSignal
  ): Promise<IncomingMessage> {
    return new Promise((resolve, reject) => {
      http
        .request(
          {
            host: '127.0.0.1',
            port: running.port,
            path: place,
            method: 'POST',
            headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
            signal: gone,
          },
          resolve
        )
        .on('error', reject)
        .end(JSON.stringify(body.stream ? { ...body, return_progress: true } : body));
    });
  }

  /** The answer comes without this as well, so only Stop and the end of the model matter here. */
  private async prepare(
    running: Running,
    request: ChatRequest,
    session: string,
    gone: globalThis.AbortSignal
  ): Promise<void> {
    const ask: Ask = async (place, body) => {
      const answer = await this.ask(running, place, body, gone);
      const type = answer.headers['content-type'] ?? '';
      if (type.startsWith('text/event-stream')) {
        for await (const event of eventsOf(answer)) this.keepsToItself(event, running, session);
        return {};
      }
      const text = (await read(answer)).toString('utf8');
      if (answer.statusCode !== 200) throw new Error(`${place}: ${text.slice(0, 200)}`);
      return JSON.parse(text);
    };
    try {
      await running.start?.prepare(session, request, ask);
    } catch (error) {
      if (gone.aborted || running.process.exitCode !== null) throw error;
      console.warn('[Brandy] The model reads everything again:', error);
    }
  }

  /** Sends the request on and the answer back, and keeps what is only meant for this app. */
  private async pass(
    running: Running,
    request: ChatRequest,
    session: string,
    res: ServerResponse,
    gone: globalThis.AbortSignal
  ): Promise<void> {
    const upstream = await this.ask(running, '/v1/chat/completions', request, gone);
    const type = upstream.headers['content-type'] ?? 'application/json';
    if (!type.startsWith('text/event-stream')) {
      const body = await read(upstream);
      res.writeHead(upstream.statusCode ?? 502, { 'content-type': type }).end(body);
      return;
    }

    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
    res.flushHeaders();
    for await (const event of eventsOf(upstream)) {
      if (!this.keepsToItself(event, running, session)) res.write(event);
    }
    res.end();
  }

  private keepsToItself(event: string, running: Running, session: string): boolean {
    const { id, offCard } = running;
    const progress = event.includes('"prompt_progress"');
    if (!progress && !event.includes('"timings"')) return false;
    const { prompt_progress: reading, timings } = readEvent(event);
    if (reading) {
      const share = shareOf(reading);
      this.tell(share < 1 ? { session, model: id, doing: 'reading', share, offCard } : null);
      return true;
    }
    if (timings && timings.prompt_n >= ENOUGH_READ) running.reads = timings.prompt_per_second;
    if (timings && timings.predicted_n >= ENOUGH) {
      const speed = this.models.list().find((model) => model.id === id)?.speed;
      this.models.learn(id, {
        speed: {
          writes: Math.round(timings.predicted_per_second * 10) / 10,
          reads: Math.round(running.reads ?? speed?.reads ?? timings.prompt_per_second),
        },
      });
    }
    return false;
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => {});
    return next;
  }

  private borrow(
    model: ModelFiles,
    session: string,
    gone: globalThis.AbortSignal
  ): Promise<Running> {
    return this.inTurn(async () => {
      gone.throwIfAborted();
      clearTimeout(this.idle);
      const how = JSON.stringify([this.models.settings(model.id), this.gaveUpOnCard(model.id)]);
      if (this.running && (this.running.id !== model.id || this.running.how !== how)) {
        await this.halt();
      }
      this.running ??= await this.wake(model, how, session, gone);
      this.running.users++;
      return this.running;
    });
  }

  private giveBack(running: Running): void {
    running.users--;
    if (running.users > 0) return;
    this.freed?.();
    this.waitForRest(Date.now());
  }

  /** Looks again and again, because memory can run low while the model has nothing to do. */
  private waitForRest(since: number): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      const { free, total, restsAfter } = this.memory;
      if (free() > reserveOf(total) && Date.now() - since < restsAfter()) this.waitForRest(since);
      else void this.rest();
    }, LOOK_EVERY);
  }

  private async halt(): Promise<void> {
    const { running } = this;
    if (!running) return;
    if (running.users > 0) await new Promise<void>((resolve) => (this.freed = resolve));
    this.freed = null;
    this.running = null;
    // Asked politely, it waits for more input and keeps its memory, except on Windows.
    running.process.kill('SIGKILL');
    await running.ended;
  }

  private async neededBy(model: ModelFiles, program: string, cards: Card[]): Promise<number> {
    const context = this.contextOf(model.id);
    const key = `${model.id} ${context}`;
    const work = this.work.get(key) ?? (await measureWork(program, model, context));
    this.work.set(key, work);
    return neededFor(model, work, cards) + reserveOf(this.memory.total);
  }

  /** What is left for the model program to keep earlier chats in, or an error without room. */
  private async spareFor(model: ModelFiles, program: string, cards: Card[]): Promise<number> {
    const { inReach, makeRoom } = this.memory;
    const needed = await this.neededBy(model, program, cards);
    if (inReach() < needed) {
      makeRoom();
      const until = Date.now() + ROOM_COMES_IN;
      while (inReach() < needed && Date.now() < until) await wait(GUARD_EVERY);
    }
    if (inReach() >= needed) return inReach() - needed;

    const other = await this.smallerThatFits(model, program, cards);
    throw new NoRoom(
      `${modelName(model.id)} needs about ${inGb(needed)} of free memory, and ${inGb(inReach())} is free now.`,
      other ? `no_room, ${other.id}` : 'no_room'
    );
  }

  private async smallerThatFits(
    model: ModelFiles,
    program: string,
    cards: Card[]
  ): Promise<ModelFiles | undefined> {
    const smaller = this.models.all().filter(({ size }) => size < model.size);
    for (const other of smaller.sort((a, b) => b.size - a.size)) {
      const needed = await this.neededBy(other, program, cards);
      if (needed <= this.memory.inReach()) return other;
    }
    return undefined;
  }

  private ranLow = () =>
    new NoRoom('The app stopped the model to keep the computer going.', 'ran_low');

  private async wake(
    model: ModelFiles,
    how: string,
    session: string,
    gone: globalThis.AbortSignal
  ): Promise<Running> {
    const { files, cards } = await this.programs();
    const settings = this.models.settings(model.id);
    const usable = cards.filter((card) => settings.card ?? !card.shared);
    const tryCards = usable.length > 0 && !this.gaveUpOnCard(model.id);
    const attempts = files.flatMap((file, index) => [
      ...(index === 0 && tryCards ? [{ file, cards: usable }] : []),
      { file, cards: [] },
    ]);
    if (attempts.length === 0) {
      throw new Error('Models cannot run on this computer. Connect an online service instead.');
    }
    fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
    fs.writeFileSync(this.logFile, '');
    const starts = this.models.startsOf(model);
    fs.mkdirSync(starts, { recursive: true });

    let problem: unknown;
    for (const { file, cards: on } of attempts) {
      const offCard = usable.length > 0 && on.length === 0;
      const tell = (share: number) =>
        this.tell({ session, model: model.id, doing: 'waking', share, offCard });
      const loading = (at: Loading) => tell(loadedOf(at, model));
      tell(0);
      const spare = await this.spareFor(model, file, on);
      gone.throwIfAborted();
      // A thinking model goes back to before its last thoughts.
      const checkpoints = settings.think ? 16 : 3;
      // Two or three chats, so that going back to one does not read all of it again.
      const kept = Math.min(
        this.memory.total / 16,
        Math.max(0, spare - checkpoints * CHECKPOINT) / 2
      );
      const args = [
        ...['serve-child', '-m', model.parts[0], '-a', model.id, '--host', '127.0.0.1'],
        ...['-c', String(this.contextOf(model.id)), '-np', '1', '--no-ui', '--offline'],
        ...['--cache-ram', String(Math.round(kept / 2 ** 20)), '--slot-save-path', starts],
        ...['--ctx-checkpoints', String(checkpoints)],
        // Windows would keep the whole file in memory, also the part that is on the card.
        ...(process.platform === 'win32' ? ['--load-mode', 'none'] : []),
        ...['--device', on.map((card) => card.id).join(',') || 'none'],
        // It reports how far it is after each batch, and a processor is slow at large ones.
        ...(on.length === 0 ? ['-b', '512'] : []),
        ...(model.eyes ? ['--mmproj', model.eyes] : []),
        ...(model.eyes && !eyesFitOnCard(model, on) ? ['--no-mmproj-offload'] : []),
        ...(settings.think
          ? ['--reasoning-budget', '1024', '--reasoning-effort', 'low']
          : ['--reasoning', 'off']),
      ];
      try {
        const running = await this.launch(file, args, model.id, how, loading, gone);
        const madeWith = [path.basename(file), model.file, model.size, this.contextOf(model.id)];
        return Object.assign(running, { offCard, start: new SharedStart(starts, madeWith, kept) });
      } catch (error) {
        // Without the card it needs even more memory.
        if (error instanceof NoRoom || gone.aborted) throw error;
        if (on.length > 0) this.failedOnCard(model.id);
        problem = error;
      }
    }
    throw new Error(
      `The model did not start. Close other large programs, or choose a smaller model. (${problem})`
    );
  }

  /** Ends the model before the computer comes to a stop, whatever it was expected to need. */
  private guard(running: Running): void {
    let looks = 0;
    const timer = setInterval(() => {
      looks = this.memory.free() < dangerOf(this.memory.total) ? looks + 1 : 0;
      if (looks === 1) this.memory.makeRoom();
      if (looks < LOOKS_IN_DANGER) return;
      running.tooBig = true;
      running.process.kill('SIGKILL');
    }, GUARD_EVERY);
    void running.ended.then(() => clearInterval(timer));
  }

  private async launch(
    file: string,
    args: string[],
    id: string,
    how: string,
    loading: (at: Loading) => void,
    gone: globalThis.AbortSignal
  ): Promise<Running> {
    const port = await freePort();
    const log = fs.createWriteStream(this.logFile, { flags: 'a' });
    log.write(`${path.basename(file)} ${args.join(' ')}\n`);
    const child = spawn(file, [...args, '--port', String(port)], {
      // With a router set, the program ends as soon as this app no longer holds its input open.
      env: { ...process.env, LLAMA_API_KEY: this.key, LLAMA_SERVER_ROUTER_PORT: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child.stderr.pipe(log, { end: false });
    child.stdin.on('error', () => {});
    const ended = new Promise<void>((resolve) => child.once('exit', () => resolve()));
    const running: Running = {
      ...{ id, how, port, process: child, ended },
      ...{ onCard: 0, users: 0, offCard: false, tooBig: false, turn: Promise.resolve() },
    };
    this.guard(running);
    // While it loads, it only listens to this one.
    const giveUp = () => child.kill('SIGKILL');
    gone.addEventListener('abort', giveUp);

    const ready = await new Promise<Ready>((resolve, reject) => {
      readline.createInterface({ input: child.stdout }).on('line', (line) => {
        if (!line.startsWith(STATE)) return void log.write(`${line}\n`);
        const { state, payload } = JSON.parse(line.slice(STATE.length)) as {
          state: string;
          payload: Ready & Partial<Loading>;
        };
        if (state === 'ready') resolve(payload);
        else if (payload?.value) loading(payload as Loading);
      });
      child.once('error', reject);
      child.once('exit', (code, signal) => {
        log.end();
        reject(running.tooBig ? this.ranLow() : new Error(`ended with ${code ?? signal}`));
        if (this.running === running) {
          this.running = null;
          if (running.onCard > 0 && !running.tooBig) this.failedOnCard(id);
        }
      });
    }).finally(() => gone.removeEventListener('abort', giveUp));

    const parts = ready.memory?.devices ?? [];
    const sizeOf = (list: typeof parts) => list.reduce((sum, { model }) => sum + model, 0);
    const inMemory = sizeOf(parts.filter(({ kind }) => kind === 'host' || kind === 'buffer_type'));
    const all = sizeOf(parts);
    running.onCard = all > 0 ? 1 - inMemory / all : 0;
    if (ready.meta?.n_ctx_train) this.models.learn(id, { limit: ready.meta.n_ctx_train });
    if (running.onCard < 1 && child.pid) {
      try {
        os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // It then competes with other programs, which is only a little less pleasant.
      }
    }
    return running;
  }
}
