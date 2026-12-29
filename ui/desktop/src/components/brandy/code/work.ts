import { getToolRequests, getToolResponses, type Message } from '../../../types/message';

/** What a step does to the computer, so it can be shown as code instead of a list of values. */
export type Work =
  | { kind: 'command'; command: string; folder: string }
  | { kind: 'written'; path: string; code: string }
  | { kind: 'changed'; path: string; diff: string };

const PATHS = ['path', 'file_path', 'file'];
const BEFORE = ['before', 'old_text', 'old_str', 'old_string'];
const AFTER = ['after', 'new_text', 'new_str', 'new_string'];
const WHOLE = ['content', 'file_text'];

/** Each model and tool has its own names for the same thing. */
export function workOf(args: Record<string, unknown>): Work | undefined {
  const text = (keys: string[]) =>
    keys.map((key) => args[key]).find((value): value is string => typeof value === 'string');

  const path = text(PATHS);
  if (path) {
    const before = text(BEFORE);
    const after = text(AFTER);
    if (before !== undefined && after !== undefined)
      return { kind: 'changed', path, diff: diffOf(before, after) };
    const code = text(WHOLE);
    if (code !== undefined) return { kind: 'written', path, code };
    return undefined;
  }
  const command = text(['command']);
  if (!command) return undefined;
  return { kind: 'command', command, folder: text(['cwd', 'workdir']) ?? '' };
}

/** Lines at both ends that stay the same are only there to find the place. */
function diffOf(before: string, after: string): string {
  const old = before ? before.split('\n') : [];
  const next = after ? after.split('\n') : [];
  let top = 0;
  while (top < old.length && top < next.length && old[top] === next[top]) top++;
  let end = 0;
  while (
    end < old.length - top &&
    end < next.length - top &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  )
    end++;
  const marked = (mark: string, lines: string[]) => lines.map((line) => `${mark}${line}`);
  return [
    ...marked(' ', old.slice(0, top)),
    ...marked('-', old.slice(top, old.length - end)),
    ...marked('+', next.slice(top, next.length - end)),
    ...marked(' ', old.slice(old.length - end)),
  ].join('\n');
}

/** The files that these steps wrote or changed, each once, as the model named them. */
export function filesWritten(messages: Message[]): string[] {
  const failed = new Set(
    messages.flatMap(getToolResponses).flatMap(({ id, toolResult }) => {
      const { status, value } = toolResult as { status?: string; value?: { isError?: boolean } };
      return status === 'error' || value?.isError ? [id] : [];
    })
  );
  const paths = messages.flatMap(getToolRequests).flatMap(({ id, toolCall }) => {
    const { value } = toolCall as { value?: { arguments?: Record<string, unknown> } };
    const work = failed.has(id) ? undefined : workOf(value?.arguments ?? {});
    return work && work.kind !== 'command' ? [work.path] : [];
  });
  return [...new Set(paths)];
}
