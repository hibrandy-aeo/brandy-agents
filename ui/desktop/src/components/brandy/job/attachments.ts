const HEADING = 'Files to use:';

/** A path that ends in a slash is a folder, for the agents as well as for this app. */
export const isFolder = (path: string): boolean => /[\\/]$/.test(path);

export function asFolder(path: string): string {
  if (isFolder(path)) return path;
  return `${path}${path.includes('\\') ? '\\' : '/'}`;
}

/** One path per line, because paths often have spaces in them. */
export function withFiles(text: string, paths: string[]): string {
  if (paths.length === 0) return text;
  const list = [HEADING, ...paths.map((path) => `- ${path}`)].join('\n');
  return text ? `${text}\n\n${list}` : list;
}

export function splitFiles(message: string): { text: string; paths: string[] } {
  const start = message.lastIndexOf(HEADING);
  const lines = message.slice(start).trimEnd().split('\n').slice(1);
  const isList = lines.length > 0 && lines.every((line) => line.startsWith('- '));
  if (start < 0 || !isList) return { text: message, paths: [] };
  return {
    text: message.slice(0, start).trimEnd(),
    paths: lines.map((line) => line.slice(2)),
  };
}

/** Longer texts are pasted from elsewhere: a file named in there was not chosen by the user. */
const TYPED_BY_HAND = 1500;
const TYPED_FILE =
  /(?:^|[\s"'(])((?:[a-z]:\\|\/)[^\n"'<>|*?]*?\.(?:png|jpe?g|webp|gif|svg|pdf|docx?|xlsx?|pptx?|csv|md|txt|html?|mp4|mov))(?=$|[\s"'),.;:!?])/gi;

/** Pictures and documents that the user names by their place in a message: naming one is a yes to reading it. */
export const typedFiles = (text: string): string[] =>
  text.length > TYPED_BY_HAND ? [] : [...text.matchAll(TYPED_FILE)].map((found) => found[1]);
