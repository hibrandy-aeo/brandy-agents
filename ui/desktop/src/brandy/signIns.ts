/**
 * Keeps the user signed in to connected tools. When a sign-in can't be renewed, the engine throws
 * it away, also when the service was only away for a moment. This notices that, tries again, and
 * either puts the sign-in back or says that the user has to sign in again.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Fetch } from './localServer';
import { findSignIn } from './registerApp';

const PREFIX = 'oauth_creds_';
const LOOK_EVERY_MS = 2000;

/** The top-level entries of a YAML file as they are written, by their name. */
export function entriesOf(text: string): Map<string, string> {
  const entries = new Map<string, string>();
  let name = '';
  for (const line of text.split(/\r?\n/)) {
    const start = /^(?:'((?:[^']|'')+)'|"([^"]+)"|([^\s#'"-][^:]*(?::[^\s:][^:]*)*)):(?:\s|$)/.exec(
      line
    );
    if (start) name = start[1]?.replaceAll("''", "'") ?? start[2] ?? start[3];
    if (name && line.trim()) entries.set(name, `${entries.get(name) ?? ''}${line}\n`);
  }
  return entries;
}

const valueOf = (block: string, field: string): string | undefined => {
  const raw = new RegExp(`^\\s+${field}: (.+)$`, 'm').exec(block)?.[1].trim();
  if (!raw || raw === 'null') return undefined;
  if (raw.startsWith('"')) return JSON.parse(raw) as string;
  return raw.startsWith("'") ? raw.slice(1, -1).replaceAll("''", "'") : raw;
};

const withValue = (block: string, field: string, value: string | number) =>
  block.replace(
    new RegExp(`^(\\s+${field}: ).+$`, 'm'),
    (_line, start: string) => `${start}${JSON.stringify(value)}`
  );

interface Tokens {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
}

const read = (file: string) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

export class SignIns {
  private readonly secrets: string;
  private readonly config: string;
  private readonly notes: string;
  private known = new Map<string, string>();
  private readonly trying = new Set<string>();

  constructor(
    configDir: string,
    private readonly fetchUrl: Fetch,
    private readonly onChange: (ended: string[]) => void,
    /** The engine remembers its keys and has to read them again. */
    private readonly onPutBack: () => void
  ) {
    this.secrets = path.join(configDir, 'secrets.yaml');
    this.config = path.join(configDir, 'config.yaml');
    this.notes = path.join(configDir, 'brandy', 'signed-out.json');
  }

  start(): void {
    this.known = this.now();
    fs.watchFile(this.secrets, { interval: LOOK_EVERY_MS }, () => void this.look());
  }

  stop(): void {
    fs.unwatchFile(this.secrets);
  }

  /** The names of the tools that need the user to sign in again. */
  ended(): string[] {
    try {
      const names = JSON.parse(read(this.notes)) as string[];
      return names.filter((name) => this.tool(name));
    } catch {
      return [];
    }
  }

  async look(): Promise<void> {
    const now = this.now();
    const gone = [...this.known].filter(([name]) => !now.has(name) && !this.trying.has(name));
    this.known = new Map([...this.known].filter(([name]) => this.trying.has(name)));
    now.forEach((block, name) => this.known.set(name, block));
    const back = this.ended().filter((name) => now.has(name));
    if (back.length > 0) this.note(this.ended().filter((name) => !now.has(name)));
    await Promise.all(gone.map(([name, block]) => this.tryAgain(name, block)));
  }

  private now(): Map<string, string> {
    return new Map(
      [...entriesOf(read(this.secrets))]
        .filter(([name]) => name.startsWith(PREFIX))
        .map(([name, block]) => [name.slice(PREFIX.length), block])
    );
  }

  /** The user removed the connection when this finds nothing. */
  private tool(name: string): { address: string; secretName?: string } | undefined {
    const listed = entriesOf(read(this.config)).get('extensions') ?? '';
    const block = listed.split(/^(?= {2}\S)/m).find((one) => valueOf(one, 'name') === name);
    const address = block && valueOf(block, 'uri');
    return address ? { address, secretName: valueOf(block, 'client_secret_key') } : undefined;
  }

  private async tryAgain(name: string, block: string): Promise<void> {
    const tool = this.tool(name);
    if (!tool) return;
    this.trying.add(name);
    try {
      const renewed = await this.renew(tool, block).catch(() => block);
      if (!this.tool(name) || this.now().has(name)) return;
      if (!renewed) return this.note([...new Set([...this.ended(), name])]);
      this.putBack(renewed);
      this.known.set(name, renewed);
    } finally {
      this.trying.delete(name);
    }
  }

  /** The sign-in with new keys, or null when the service doesn't accept it any more. */
  private async renew(
    { address, secretName }: { address: string; secretName?: string },
    block: string
  ): Promise<string | null> {
    const refresh = valueOf(block, 'refresh_token');
    if (!refresh) return null;
    const { resource, details } = await findSignIn(address, 'token_endpoint', this.fetchUrl);
    if (!details) throw new Error('The service can’t be reached.');
    const secretBlock = secretName && entriesOf(read(this.secrets)).get(secretName);
    const secret = secretBlock && valueOf(` ${secretBlock}`, secretName);
    const answer = await this.fetchUrl(details.token_endpoint as string, {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh,
        client_id: valueOf(block, 'client_id') ?? '',
        ...(secret ? { client_secret: secret } : {}),
        ...(typeof resource?.resource === 'string' ? { resource: resource.resource } : {}),
      }).toString(),
    });
    if (answer.status >= 400 && answer.status < 500 && ![408, 429].includes(answer.status)) {
      return null;
    }
    if (!answer.ok) throw new Error(`The service answered ${answer.status}.`);
    const tokens = (await answer.json()) as Tokens;
    let next = withValue(block, 'access_token', tokens.access_token);
    if (tokens.refresh_token) next = withValue(next, 'refresh_token', tokens.refresh_token);
    if (tokens.expires_in) next = withValue(next, 'expires_in', tokens.expires_in);
    return withValue(next, 'token_received_at', Math.floor(Date.now() / 1000));
  }

  private putBack(block: string): void {
    const text = read(this.secrets);
    const temp = `${this.secrets}.brandy`;
    // Without any key the engine writes an empty map.
    const others = text.trim() === '{}' ? '' : text;
    fs.writeFileSync(temp, `${others}${block}`, { mode: 0o600 });
    fs.renameSync(temp, this.secrets);
    this.onPutBack();
  }

  private note(names: string[]): void {
    fs.mkdirSync(path.dirname(this.notes), { recursive: true });
    fs.writeFileSync(this.notes, JSON.stringify(names));
    this.onChange(this.ended());
  }
}
