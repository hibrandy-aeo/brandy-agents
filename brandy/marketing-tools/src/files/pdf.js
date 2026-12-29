// The text of a PDF. Mozilla's reader stays in memory once it is loaded, about 50 MB, and a strange file
// can keep it busy for minutes. So it runs in a program of its own that ends after each file.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LONGEST_MS = 60_000;
const MOST_PAGES = 1500;

/** What our program has to be called with to start itself: nothing when it is compiled into one file. */
const itself = () => (/^(?:node|bun)(?:\.exe)?$/i.test(path.basename(process.execPath)) ? [fileURLToPath(new URL('../main.js', import.meta.url))] : []);

/** Runs in the program of its own. Prints { pages: [text] } or { error }. */
export async function printPdf(file, most) {
  const print = process.stdout.write.bind(process.stdout);
  // The reader tells the console about every small fault of a file, and that it can't draw here.
  console.log = console.warn = console.info = () => {};
  globalThis.DOMMatrix ??= class {};
  globalThis.Path2D ??= class {};
  globalThis.ImageData ??= class {};
  let result;
  try {
    globalThis.pdfjsWorker = await import('../../vendor/pdfjs/pdf.worker.min.mjs');
    const { getDocument } = await import('../../vendor/pdfjs/pdf.min.mjs');
    const pdf = await getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0, disableFontFace: true, useSystemFonts: false, isEvalSupported: false }).promise;
    const pages = [];
    let length = 0;
    for (let n = 1; n <= Math.min(pdf.numPages, MOST_PAGES) && length < most; n++) {
      const text = lines((await (await pdf.getPage(n)).getTextContent()).items);
      pages.push(text);
      length += text.length;
    }
    result = { count: pdf.numPages, pages };
  } catch (error) {
    result = { error: error?.name === 'PasswordException' ? 'This PDF is locked with a password. Ask the user for a copy without one.' : 'This PDF could not be read. It may be damaged.' };
  }
  await new Promise((done) => print(JSON.stringify(result), done));
}

/** Text pieces of a page as lines, with an empty line where the page leaves a gap. */
function lines(items) {
  let text = '';
  let last;
  for (const { str, hasEOL, transform, height } of items) {
    if (str?.trim()) {
      const y = transform[5];
      if (last && text.endsWith('\n') && Math.abs(last.y - y) > 2.2 * Math.max(height, last.height, 1)) text += '\n';
      last = { y, height };
    }
    text += str ?? '';
    if (hasEOL) text += '\n';
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function pdfPages(file, most) {
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [...itself(), 'pdf', file, String(most)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const clock = setTimeout(() => child.kill(), LONGEST_MS);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (more) => (out += more));
    child.on('error', failed);
    child.on('close', () => {
      clearTimeout(clock);
      let result = { error: 'This PDF took too long to read. Ask the user for the pages that matter as a file of their own.' };
      try {
        result = JSON.parse(out);
      } catch {
        // Stopped before it was done.
      }
      if (result.error) failed(new Error(result.error));
      else done(result);
    });
  });
}
