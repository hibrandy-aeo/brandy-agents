import { BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { ResultDocument } from './api';

const PAPER = `
body{margin:0;font:11.5pt/1.55 "Segoe UI",-apple-system,"Helvetica Neue",Arial,sans-serif;color:#0a0a0a}
h1{font-size:23pt;line-height:1.2;margin:0 0 14pt}h2{font-size:15pt;margin:20pt 0 6pt}h3{font-size:12.5pt;margin:16pt 0 4pt}
h1,h2,h3,h4{break-after:avoid}p,ul,ol,table,pre,blockquote{margin:0 0 9pt}li{margin:2pt 0}
table{border-collapse:collapse;width:calc(100% - 1px)}th,td{border:1px solid #c9c2e6;padding:5pt 7pt;text-align:left;vertical-align:top}
tr,img,pre,blockquote{break-inside:avoid}img{max-width:100%}pre{white-space:pre-wrap;font-size:9.5pt}
blockquote{border-left:2pt solid #7157ff;padding-left:10pt}a{color:#5234e0}
`;

const escapeHtml = (text: string) =>
  text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export const documentPage = (title: string, html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${PAPER}</style></head><body>${html}</body></html>`;

/** A name every system accepts, without the parts Windows reserves. */
export const fileName = (name: string) =>
  name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, '') || 'Document';

export async function printPdf(title: string, html: string): Promise<Buffer> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
  });
  try {
    const page = Buffer.from(documentPage(title, html)).toString('base64');
    await window.loadURL(`data:text/html;charset=utf-8;base64,${page}`);
    return await window.webContents.printToPDF({
      pageSize: 'A4',
      margins: { top: 0.8, bottom: 0.8, left: 0.85, right: 0.85 },
    });
  } finally {
    window.destroy();
  }
}

function freeName(dir: string, name: string, text: string): string {
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${name}${n > 1 ? ` ${n}` : ''}.md`);
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') === text) return file;
  }
}

/**
 * Puts the results of a workflow in a folder of their own. A result that changed since the
 * last time gets a new file, so nothing the user edited is ever written over.
 */
export function saveResults(root: string, folder: string, documents: ResultDocument[]): string {
  const dir = path.join(root, 'Results', fileName(folder));
  fs.mkdirSync(dir, { recursive: true });
  documents.forEach(({ title, text }) => {
    const content = `${text.trim()}\n`;
    fs.writeFileSync(freeName(dir, fileName(title), content), content);
  });
  return dir;
}
