// The few things about XML that Word and Excel files need.
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

export const x = (text) =>
  String(text ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const charOf = (code) => {
  const number = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code);
  return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : '';
};
export const unescape = (text) => text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d+|x[0-9a-f]+));/gi, (_, name, code) => (name ? NAMES[name.toLowerCase()] : charOf(code)));
