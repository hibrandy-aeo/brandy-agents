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
