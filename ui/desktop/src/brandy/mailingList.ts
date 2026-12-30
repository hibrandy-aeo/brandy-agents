/**
 * The mailing list on hibrandy.com, which people join for the bonus pack. An address is only kept
 * with a yes to emails. The app needs none of this, so it never waits for our website.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Fetch } from './localServer';
import { readSealed, writeSealed } from './sealed';

export const MAILING_PLACE = 'https://hibrandy.com';
const PATIENCE_MS = 6000;
/** What people read beside the box. Our server keeps it with their yes. */
const WORDING = 'Send me tips and news from Brandy by email. No spam. Unsubscribe anytime.';

interface Member {
  email: string;
  agreedAt: string;
  /** What our server gave for taking the address off again. Without it, it doesn't have it yet. */
  stop?: string;
}

export class MailingList {
  private readonly file: string;
  private sending: Promise<void> | null = null;

  constructor(
    private readonly place: string,
    private readonly version: string,
    configDir: string,
    private readonly fetchUrl: Fetch
  ) {
    this.file = path.join(configDir, 'brandy', 'mailing-list.json');
  }

  /** Empty for people who are not on the list. */
  email(): string {
    return this.member?.email ?? '';
  }

  async join(typed: string): Promise<string> {
    const email = typed.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw wrongAddress();
    writeSealed(this.file, { email, agreedAt: new Date().toISOString() } satisfies Member);
    await this.send();
    if (!this.member) throw wrongAddress();
    return email;
  }

  /** Tells our server about an address that it doesn't have yet. A later start tries again. */
  send(): Promise<void> {
    this.sending ??= this.tell().finally(() => (this.sending = null));
    return this.sending;
  }

  /** Also when the address never left this computer. */
  async leave(): Promise<void> {
    await this.sending;
    const stop = this.member?.stop;
    if (stop) {
      const answer = await this.post('/api/app/emails/stop', { stop }).catch(() => null);
      if (!answer?.ok) {
        throw new Error(
          'hibrandy.com can’t be reached right now. Try again in a moment, or use the link in any of our emails.'
        );
      }
    }
    this.forget();
  }

  private get member(): Member | null {
    return readSealed<Member>(this.file);
  }

  private async tell(): Promise<void> {
    const member = this.member;
    if (!member || member.stop) return;
    const answer = await this.post('/api/app/emails', {
      email: member.email,
      wording: WORDING,
      agreed_at: member.agreedAt,
      app_version: this.version,
    }).catch(() => null);
    if (!answer) return;
    const { stop, error } = (await answer.json().catch(() => ({}))) as {
      stop?: string;
      error?: string;
    };
    if (error === 'invalid_email') this.forget();
    else if (answer.ok && stop) writeSealed(this.file, { ...member, stop } satisfies Member);
  }

  private post(where: string, body: unknown): Promise<Response> {
    return this.fetchUrl(`${this.place}${where}`, {
      method: 'POST',
      signal: AbortSignal.timeout(PATIENCE_MS),
      headers: {
        'content-type': 'application/json',
        'user-agent': `Brandy-Agents/${this.version}`,
      },
      body: JSON.stringify(body),
    });
  }

  private forget(): void {
    fs.rmSync(this.file, { force: true });
  }
}

const wrongAddress = () => new Error('Enter an email address like name@example.com.');
