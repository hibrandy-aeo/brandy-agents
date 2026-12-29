import type { LibraryFile } from '../../../brandy/api';
import { languageOfFile } from '../../../utils/codeFiles';

/** What the app can show by itself. Everything else opens in its own app. */
const SHOWN = /\.(pdf|xlsx|docx|txt|csv|log|png|jpe?g|webp|gif|mp4|webm)$/i;
export const canShow = (name: string) => SHOWN.test(name) || !!languageOfFile(name);

const decoded = (text: string) => {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
};

/** Where ChatGPT believes that it keeps its files. */
const MODEL_FOLDER = /^\/+mnt\/data\//;

/** The path in a link that stands for a file and not for a web page. */
export function linkedPath(href: string): string | null {
  if (!href || href.startsWith('#')) return null;
  const path = decoded(href).replace(/\\/g, '/');
  if (/^[a-z]:\//i.test(path)) return path;
  const [, scheme, rest] = /^([a-z][a-z\d+.-]*):(.*)$/i.exec(path) ?? [];
  if (!scheme) return path;
  if (!/^(sandbox|file|attachment)$/i.test(scheme)) return null;
  return rest
    .replace(MODEL_FOLDER, '')
    .replace(/^\/+(?=[a-z]:\/)/i, '')
    .replace(/^\/\/+/, '/');
}

const comparable = (path: string) => path.replace(/\\/g, '/').toLowerCase();

/** The file that a link means: the same path, else the end of it, else the newest of that name. */
export function linkedFile(path: string, files: LibraryFile[]): LibraryFile | undefined {
  const wanted = comparable(path).replace(/^(\.\/)+/, '');
  const name = wanted.split('/').pop();
  if (!name) return undefined;
  return (
    files.find((file) => comparable(file.path) === wanted) ??
    files.find((file) => comparable(file.path).endsWith(`/${wanted.replace(/^\/+/, '')}`)) ??
    files.find((file) => file.name.toLowerCase() === name)
  );
}
