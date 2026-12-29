/**
 * Stands between the agents' engine and the online services it is told to use, because the engine
 * lets nobody else shorten what it sends. Keys and answers go through here untouched.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { ServiceFacts } from './api';
import { leaner } from './leaner';
import { headersOf, passOn, read, whileListening, type Fetch } from './localServer';
import type { OtherSkills } from './otherSkills';
import { readOnce } from './reuse';

interface Service {
  /** Where the engine reads the address from. */
  setting: string;
  usual: string;
  /** What the user has saved when this one is connected. */
  onlyWith?: string;
  /** Runs on the user's computer, and the engine looks for it as soon as it has an address. */
  nearby?: true;
}

const SERVICES: Record<string, Service> = {
  anthropic: { setting: 'ANTHROPIC_HOST', usual: 'https://api.anthropic.com' },
  google: { setting: 'GOOGLE_HOST', usual: 'https://generativelanguage.googleapis.com' },
  openrouter: { setting: 'OPENROUTER_HOST', usual: 'https://openrouter.ai' },
  xai: { setting: 'XAI_HOST', usual: 'https://api.x.ai/v1' },
  openai: {
    setting: 'OPENAI_HOST',
    usual: 'https://api.openai.com',
    onlyWith: 'OPENAI_API_KEY',
  },
  ollama: {
    setting: 'OLLAMA_HOST',
    usual: 'http://localhost:11434',
    onlyWith: 'OLLAMA_HOST',
    nearby: true,
  },
  lmstudio: {
    setting: 'LMSTUDIO_HOST',
    usual: 'http://localhost:1234',
    onlyWith: 'LMSTUDIO_HOST',
    nearby: true,
  },
};

export class OnlineServices {
  /** New with each start, because it only has to be the same for chats that go on side by side. */
  private readonly app = crypto.randomUUID();

  constructor(
    private readonly configDir: string,
    private readonly otherSkills: OtherSkills,
    private readonly fetchUrl: Fetch
  ) {}

  /** What tells the engine to come here. It asks once, so what is connected later counts too. */
  env(port: number): Record<string, string> {
    return Object.fromEntries(
      Object.entries(SERVICES)
        .filter(([, service]) => !service.nearby || this.isConnected(service))
        .filter(([, service]) => /^https?:\/\//.test(this.addressOf(service)))
        .map(([name, { setting }]) => [setting, `http://127.0.0.1:${port}/${name}`])
    );
  }

  /** What the engine gets wrong about these services, because it only knows the way to here. */
  facts(): Record<string, ServiceFacts> {
    return Object.fromEntries(
      Object.entries(SERVICES).map(([name, service]) => [
        name,
        {
          setting: service.setting,
          address: this.addressOf(service),
          connected: this.isConnected(service),
        },
      ])
    );
  }

  handles = (url: string) => url.split('/')[1] in SERVICES;

  async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const [, name, rest] = /^\/([^/?]+)(.*)$/.exec(req.url!)!;
    const signal = whileListening(res);
    const sent = await read(req);
    const isJson = req.headers['content-type']?.includes('json');
    const body = isJson
      ? leaner(await this.otherSkills.leaveOut(sent.toString('utf8')), { browserLater: true })
      : sent;
    const send = (what: typeof body) =>
      this.fetchUrl(this.addressOf(SERVICES[name]).replace(/\/+$/, '') + rest, {
        method: req.method,
        headers: headersOf(req),
        body: what.length > 0 ? what : undefined,
        signal,
      });
    try {
      const first = typeof body === 'string' && body ? readOnce(name, body, this.app) : body;
      let answer = await send(first);
      // Behind an address of the user's own there may be something that takes only what it knows.
      if (answer.status === 400 && first !== body) answer = await send(body);
      await passOn(answer, res);
    } catch {
      // The engine then says what it says when a service can't be reached.
      res.destroy();
    }
  }

  /** The engine takes some for connected as soon as they have an address. */
  private isConnected({ onlyWith }: Service): boolean {
    return !onlyWith || this.saved(onlyWith) !== undefined;
  }

  private addressOf({ setting, usual }: Service): string {
    return this.saved(setting) || usual;
  }

  private saved(name: string): string | undefined {
    const line = new RegExp(`^${name}:\\s*(["']?)(.*?)\\1\\s*$`, 'm');
    const read = (file: string) => {
      try {
        return line.exec(fs.readFileSync(path.join(this.configDir, file), 'utf8'))?.[2];
      } catch {
        return undefined;
      }
    };
    return process.env[name] ?? read('config.yaml') ?? read('secrets.yaml');
  }
}
