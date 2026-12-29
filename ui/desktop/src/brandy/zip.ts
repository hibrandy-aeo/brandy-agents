import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;
const LINK = 0o120000;

export interface ZipLimits {
  files: number;
  bytes: number;
}

/** Unpacks regular files only. Links and paths that leave the folder are ignored. */
export function unzip(archive: Buffer, to: string, limits: ZipLimits): void {
  const broken = () => new Error('This zip file is damaged. Save it again and try once more.');
  let end = archive.length - 22;
  while (end >= 0 && archive.readUInt32LE(end) !== END) end -= 1;
  if (end < 0) throw broken();

  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  let files = 0;
  let bytes = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > archive.length || archive.readUInt32LE(at) !== ENTRY) throw broken();
    const method = archive.readUInt16LE(at + 10);
    const packed = archive.readUInt32LE(at + 20);
    const size = archive.readUInt32LE(at + 24);
    const nameLength = archive.readUInt16LE(at + 28);
    const mode = archive.readUInt32LE(at + 38) >>> 16;
    const local = archive.readUInt32LE(at + 42);
    const name = archive.toString('utf8', at + 46, at + 46 + nameLength).replace(/\\/g, '/');
    at += 46 + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);

    const target = path.resolve(to, name);
    const relative = path.relative(to, target);
    const outside = !relative || relative.startsWith('..') || path.isAbsolute(relative);
    if (name.endsWith('/') || outside || (mode & 0o170000) === LINK) continue;

    files += 1;
    bytes += size;
    if (files > limits.files || bytes > limits.bytes) throw new Error('This file is too large.');
    if (local + 30 > archive.length || archive.readUInt32LE(local) !== LOCAL) throw broken();
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const data = archive.subarray(start, start + packed);
    let content = data;
    if (method === 8) {
      try {
        content = inflateRawSync(data, { maxOutputLength: Math.max(size, 1) });
      } catch {
        throw broken();
      }
    } else if (method !== 0) throw broken();
    if (content.length !== size) throw broken();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}
