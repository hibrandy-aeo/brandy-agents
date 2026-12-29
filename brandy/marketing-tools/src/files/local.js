// Whether an agent means a file on this computer or a page on the web.
import { fileURLToPath } from 'node:url';

const ENDINGS = 'pdf docx xlsx pptx doc xls ppt odt ods odp rtf pages numbers key csv tsv txt md markdown json xml yaml yml log srt vtt ics'.split(' ');
const NAMED = new RegExp(`\\.(?:${ENDINGS.join('|')})$`, 'i');

/** The path of the file, or '' for a web address. "report.pdf" is a file, "example.com/report.pdf" is not. */
export function pathOf(text) {
  const said = String(text ?? '').trim().replace(/^["'<]|["'>]$/g, '');
  if (/^file:/i.test(said)) {
    try {
      return fileURLToPath(said);
    } catch {
      return said;
    }
  }
  if (/^[a-z][a-z0-9+.-]+:/i.test(said)) return ''; // Longer than the one letter of a drive.
  if (/^(?:[a-z]:|[\\/~]|\.{1,2}[\\/])/i.test(said)) return said;
  if (!NAMED.test(said)) return '';
  const [first, ...more] = said.split(/[\\/]/);
  return more.length && /^[^\s.]+(?:\.[^\s.]+)+$/.test(first) ? '' : said;
}
