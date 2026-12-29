/**
 * What every chat used and made, from the engine's own records on this computer.
 * They are only ever read here, and nothing of what was said leaves this file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { workOf } from '../components/brandy/code/work';
import type { ChatUsage, UsageReport } from './api';

interface Change {
  path: string;
  added: number;
  removed: number;
}

interface Counted {
  id: string;
  parent: string | null;
  schedule: string | null;
  input: number;
  output: number;
  cache: number;
}

/**
 * Some services count the text a model had seen before as part of the input, others only in the
 * total. What the total holds on top of input and output is such text too.
 */
const COUNTS = `
  select s.id, s.parent_session_id parent, s.schedule_id schedule,
    coalesce(sum(case when l.total_tokens > l.input_tokens + l.output_tokens
      then l.input_tokens else l.input_tokens - coalesce(l.cache_read_tokens, 0) end), 0) input,
    coalesce(sum(l.output_tokens), 0) output,
    coalesce(sum(case when l.total_tokens > l.input_tokens + l.output_tokens
      then l.total_tokens - l.input_tokens - l.output_tokens
      else coalesce(l.cache_read_tokens, 0) end), 0) cache
  from sessions s left join usage_ledger l on l.session_id = s.id
  group by s.id`;

const STEPS = `
  select id, session_id session, content_json content from messages
  where id > ? and (content_json like '%path":%' or content_json like '%"isError":true%'
    or content_json like '%"status":"error"%')
  order by id`;

const lines = (text: string) => (text ? text.replace(/\n$/, '').split('\n').length : 0);

function changeOf(args: Record<string, unknown>): Change | undefined {
  const work = workOf(args);
  if (work?.kind === 'written') return { path: work.path, added: lines(work.code), removed: 0 };
  if (work?.kind !== 'changed') return undefined;
  const marked = (mark: string) =>
    work.diff.split('\n').filter((line) => line.startsWith(mark)).length;
  return { path: work.path, added: marked('+'), removed: marked('-') };
}

export class Usage {
  private readonly file: string;
  private last = 0;
  /** By chat and then by step, since the engine writes a chat again when it sums it up. */
  private readonly changes = new Map<string, Map<string, Change>>();

  constructor(dataRoot: string) {
    this.file = path.join(dataRoot, 'data', 'sessions', 'sessions.db');
  }

  report(): UsageReport {
    if (!fs.existsSync(this.file)) return { since: null, chats: [] };
    const db = new DatabaseSync(this.file, { readOnly: true, timeout: 2000 });
    try {
      this.readSteps(db);
      const { since } = db
        .prepare('select min(created_timestamp) since from usage_ledger')
        .get() as { since: number | null };
      const counted = db.prepare(COUNTS).all() as unknown as Counted[];
      return { since: since && since * 1000, chats: this.chats(counted) };
    } finally {
      db.close();
    }
  }

  private readSteps(db: DatabaseSync): void {
    for (const row of db.prepare(STEPS).iterate(this.last)) {
      const { id, session, content } = row as { id: number; session: string; content: string };
      this.last = id;
      const steps = this.changes.get(session) ?? new Map<string, Change>();
      this.changes.set(session, steps);
      for (const part of JSON.parse(content)) {
        const change =
          part.type === 'toolRequest' && changeOf(part.toolCall?.value?.arguments ?? {});
        if (change) steps.set(part.id, change);
        const result = part.type === 'toolResponse' && part.toolResult;
        if (result && (result.status === 'error' || result.value?.isError)) steps.delete(part.id);
      }
    }
  }

  /** A helper that an agent called in works for the chat it was called from. */
  private chats(counted: Counted[]): ChatUsage[] {
    const byId = new Map(counted.map((one) => [one.id, one]));
    for (const id of this.changes.keys()) if (!byId.has(id)) this.changes.delete(id);
    const chats = new Map<string, ChatUsage>();
    for (const one of counted) {
      const { id, schedule } = (one.parent && byId.get(one.parent)) || one;
      const chat = chats.get(id) ?? {
        id,
        schedule,
        tokens: { input: 0, output: 0, cache: 0 },
        code: { added: 0, removed: 0 },
        files: [],
      };
      chats.set(id, chat);
      chat.tokens.input += one.input;
      chat.tokens.output += one.output;
      chat.tokens.cache += one.cache;
      for (const change of this.changes.get(one.id)?.values() ?? []) {
        chat.code.added += change.added;
        chat.code.removed += change.removed;
        if (!chat.files.includes(change.path)) chat.files.push(change.path);
      }
    }
    return [...chats.values()];
  }
}
