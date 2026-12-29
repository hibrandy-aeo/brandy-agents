/**
 * What all chats with a model on this computer begin with, its tools and the instructions, is most
 * of the first request. The model reads it once. A file keeps what it made of it, so that the next
 * new chat goes on from there, also after a restart. The file never holds anything from a chat.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { OWN_PART } from './reuse';

type Json = Record<string, unknown>;
type Tokens = number[];

interface Request {
  messages: { role: string; content?: unknown }[];
  tools?: unknown;
}

/** Asks the program that runs the model. */
export type Ask = (place: string, body: Json) => Promise<Json>;

/** Reading less than this again takes hardly longer than getting it from a file. */
const WORTH_IT = 1500;
/** A thread, the main chat and a helper begin differently. */
const FILES = 3;
const FREE_AFTER = 5 * 2 ** 30;
/** A chat needs more room in memory than its start does. */
const CHAT_TO_START = 1.5;
/** What follows can melt into the last word. */
const MAY_CHANGE = 2;

const isInstructions = ({ role }: { role: string }) => role === 'system' || role === 'developer';

const hash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);

function common<T extends string | Tokens>(a: T, b: T): T {
  let end = 0;
  while (end < a.length && end < b.length && a[end] === b[end]) end++;
  return a.slice(0, end) as T;
}

/** The part that belongs to one agent stays out when it is the smaller part. */
function forAllAgents(text: string): string {
  const end = text.indexOf(OWN_PART);
  return end > text.length / 2 ? text.slice(0, end) : text;
}

export class SharedStart {
  /** The last chats, the one the model has in mind first. */
  private chats: string[] = [];
  private readonly starts = new Map<string, Tokens>();
  private size = 0;

  constructor(
    private readonly folder: string,
    /** Another model, program or size reads the same words into something else. */
    private readonly madeWith: unknown,
    /** What the program may use to keep earlier chats in mind. */
    private readonly memory: number
  ) {}

  /** Call it before each request. Without it the request works too, only slower. */
  async prepare(session: string, request: Request, ask: Ask): Promise<void> {
    // A chat that was summed up begins with other words, so it counts as another one.
    const chat = hash([session, request.messages.find((message) => !isInstructions(message))]);
    const [inMind, ...earlier] = this.chats;
    const kept = this.size ? Math.floor(this.memory / (this.size * CHAT_TO_START)) : 0;
    const isKept = earlier.slice(0, kept).includes(chat);
    this.chats = [chat, ...this.chats.filter((other) => other !== chat)].slice(0, 10);
    if (inMind === chat || isKept) return;

    const tokens = await this.startOf(request, ask);
    if (tokens.length < WORTH_IT) return;
    const name = `${hash([this.madeWith, tokens])}.start`;
    // A word that no chat begins with makes the program put the last chat aside.
    if (inMind) await ask('/completion', { prompt: [tokens[0] === 0 ? 1 : 0], n_predict: 0 });
    if (await this.load(name, ask)) return;
    if (!(await this.hasRoom())) return;
    await ask('/completion', { prompt: tokens, n_predict: 0, stream: true });
    await this.save(name, ask);
  }

  /** The program itself puts instructions and tools together, each model in its own way. */
  private async startOf(request: Request, ask: Ask): Promise<Tokens> {
    const messages = request.messages.filter(isInstructions);
    const same = hash([messages, request.tools]);
    const known = this.starts.get(same);
    if (known) return known;

    const textFor = async (content: string) => {
      const all = [...messages, { role: 'user', content }];
      const { prompt } = await ask('/apply-template', { ...request, messages: all });
      return String(prompt);
    };
    const tokensOf = async (content: string) => {
      const how = { add_special: true, parse_special: true };
      return (await ask('/tokenize', { content, ...how })).tokens as Tokens;
    };
    const [one, two] = [await textFor('One'), await textFor('Two')];
    const text = forAllAgents(common(one, two));
    const tokens = common(await tokensOf(one), await tokensOf(text)).slice(0, -MAY_CHANGE);
    this.starts.set(same, tokens);
    return tokens;
  }

  private async load(filename: string, ask: Ask): Promise<boolean> {
    const file = path.join(this.folder, filename);
    this.size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? this.size;
    if (!fs.existsSync(file)) return false;
    try {
      await ask('/slots/0?action=restore', { filename });
      fs.utimesSync(file, new Date(), new Date());
      return true;
    } catch (error) {
      console.warn('[Brandy] Could not use what the model read before:', error);
      fs.rmSync(file, { force: true });
      return false;
    }
  }

  private async hasRoom(): Promise<boolean> {
    try {
      const { bavail, bsize } = await fs.promises.statfs(this.folder);
      return bavail * bsize > FREE_AFTER;
    } catch {
      return false;
    }
  }

  private async save(filename: string, ask: Ask): Promise<void> {
    const file = path.join(this.folder, filename);
    try {
      // Half a file, when the computer goes off now, must not look like a whole one.
      await ask('/slots/0?action=save', { filename: `${filename}.part` });
      fs.renameSync(`${file}.part`, file);
      this.size = fs.statSync(file).size;
      this.clear();
    } catch (error) {
      console.warn('[Brandy] Could not keep what the model read:', error);
      fs.rmSync(`${file}.part`, { force: true });
    }
  }

  /** Leaves the ones used last. */
  private clear(): void {
    const files = fs.readdirSync(this.folder).map((name) => path.join(this.folder, name));
    const used = new Map(files.map((file) => [file, fs.statSync(file).mtimeMs]));
    files.sort((a, b) => used.get(b)! - used.get(a)!);
    for (const file of files.slice(FILES)) fs.rmSync(file, { force: true });
  }
}
