// Reads single parts of a zip file, which is what Word, Excel and PowerPoint files are.
import { inflateRawSync } from 'node:zlib';

const LARGEST_PART = 150_000_000;

/** A function that gives a part as text, or '' when the file has none of that name, and `names` of all parts. */
export function unzip(file) {
  const broken = () => new Error('This file is damaged, or it is not what its name says.');
  let end = file.length - 22;
  const last = Math.max(0, end - 65_535);
  while (end >= last && file.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < last) throw broken();
  const index = new Map();
  try {
    let at = file.readUInt32LE(end + 16);
    for (let left = file.readUInt16LE(end + 10); left > 0 && file.readUInt32LE(at) === 0x02014b50; left--) {
      const [name, extra, note] = [28, 30, 32].map((from) => file.readUInt16LE(at + from));
      index.set(file.toString('utf8', at + 46, at + 46 + name), { how: file.readUInt16LE(at + 10), size: file.readUInt32LE(at + 20), from: file.readUInt32LE(at + 42) });
      at += 46 + name + extra + note;
    }
  } catch {
    throw broken();
  }
  const part = (name) => {
    const found = index.get(name);
    if (!found) return '';
    const from = found.from + 30 + file.readUInt16LE(found.from + 26) + file.readUInt16LE(found.from + 28);
    const packed = file.subarray(from, from + found.size);
    try {
      return (found.how ? inflateRawSync(packed, { maxOutputLength: LARGEST_PART }) : packed).toString('utf8');
    } catch (error) {
      throw error?.code === 'ERR_BUFFER_TOO_LARGE' ? new Error('This file is too large to read. Save the part that matters as a file of its own.') : broken();
    }
  };
  return Object.assign(part, { names: [...index.keys()] });
}
