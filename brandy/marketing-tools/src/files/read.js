// The text of a file on this computer or behind a web address, for agents to read.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BROWSER_UA } from '../../vendor/ai-ready-check/bots.js';
import { OFFICE } from './office.js';
import { pdfPages } from './pdf.js';

const OLD = { doc: 'docx', xls: 'xlsx', ppt: 'pptx', odt: 'docx', ods: 'xlsx', odp: 'pptx', pages: 'docx', numbers: 'xlsx', key: 'pptx', rtf: 'docx' };

function plainText(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.toString('utf16le').slice(1);
  if (buffer.subarray(0, 8000).includes(0)) return undefined;
  const text = buffer.toString('utf8').replace(/^\ufeff/, '');
  // Older programs on Windows still write their own letters, which break in UTF-8.
  return text.includes('\ufffd') ? new TextDecoder('windows-1252').decode(buffer) : text;
}

/**
 * Gives { text, whole }. `upTo` is how much of it anyone will look at, so a long PDF isn't read to its
 * end and `whole` is false then.
 */
export async function fileText(file, upTo = 40_000) {
  const ending = path.extname(file).slice(1).toLowerCase();
  if (OLD[ending]) throw new Error(`"${path.basename(file)}" is in a format that can't be read here. Ask the user to save it as .${OLD[ending]} or as a PDF.`);
  if (ending === 'pdf') {
    const { count, pages } = await pdfPages(file, upTo);
    if (!pages.some(Boolean)) throw new Error(`"${path.basename(file)}" has ${count} page${count === 1 ? '' : 's'} of pictures and no text, like a scan. Look at the pages as pictures if you have a tool for that, or ask the user for the text.`);
    return { text: pages.map((text, i) => `## Page ${i + 1} of ${count}\n${text}`).join('\n\n'), whole: pages.length === count };
  }
  const buffer = readFileSync(file);
  if (!buffer.length) throw new Error(`"${path.basename(file)}" is empty.`);
  if (OFFICE[ending]) {
    // A file with a password isn't a zip file but an old container.
    if (buffer.subarray(0, 4).toString('hex') === 'd0cf11e0') throw new Error(`"${path.basename(file)}" is locked with a password. Ask the user for a copy without one.`);
    return { text: OFFICE[ending](buffer), whole: true };
  }
  const text = plainText(buffer);
  if (text === undefined) throw new Error(`"${path.basename(file)}" is not a text, PDF, Word, Excel or PowerPoint file.`);
  return { text, whole: true };
}

const KINDS = [
  [/pdf/, 'pdf'],
  [/wordprocessingml/, 'docx'],
  [/spreadsheetml/, 'xlsx'],
  [/presentationml/, 'pptx'],
];
const LARGEST_FROM_WEB = 25_000_000;

/** Which kind of document an answer from the web is, or '' for a page. Some servers only say "a file". */
export function endingOf({ url, headers }) {
  const type = headers['content-type'] ?? '';
  const known = KINDS.find(([says]) => says.test(type))?.[1];
  if (known || !/octet-stream|download|zip|^$/.test(type)) return known ?? '';
  const name = `${headers['content-disposition'] ?? ''} ${new URL(url).pathname}`;
  return /\.(pdf|docx|xlsx|pptx)\b/i.exec(name)?.[1].toLowerCase() ?? '';
}

/** Reads a document behind an address, by way of a file that is gone again afterwards. */
export async function webFile(url, ending, upTo) {
  const large = () => new Error(`${url} is a file of more than 25 MB, which is too large to read here.`);
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { 'user-agent': BROWSER_UA } });
  if (!res.ok) throw new Error(`${url} answered with status ${res.status}.`);
  if (Number(res.headers.get('content-length')) > LARGEST_FROM_WEB) throw large();
  const parts = [];
  let size = 0;
  for await (const part of res.body) {
    size += part.length;
    if (size > LARGEST_FROM_WEB) throw large();
    parts.push(part);
  }
  const folder = mkdtempSync(path.join(tmpdir(), 'brandy-'));
  try {
    const file = path.join(folder, `${decodeURIComponent(path.posix.basename(new URL(url).pathname)).replace(/[^\p{L}\p{N} ._-]|\.\w+$/gu, '').slice(0, 60) || 'file'}.${ending}`);
    writeFileSync(file, Buffer.concat(parts));
    return await fileText(file, upTo);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
