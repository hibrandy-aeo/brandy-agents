const END_OF_LIST = 0x06054b50;
const LISTED = 0x02014b50;
/** A longer part would keep the window busy for seconds. */
const LONGEST_PART = 12 * 1024 * 1024;

export interface Parts {
  read(name: string): Promise<Uint8Array | null>;
  xml(name: string): Promise<Document | null>;
  /** The files that a part names by an id, such as its pictures and links. */
  related(name: string): Promise<Map<string, string>>;
  /** The part that all others hang on. */
  main(): Promise<string>;
}

/** Looks into an Office file, which is a zip file with XML in it. */
export function openParts(bytes: Uint8Array): Parts {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (from: number, length: number) =>
    new TextDecoder().decode(bytes.subarray(from, from + length));

  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_LIST) end--;
  if (end < 0) throw new Error('This is not an Office file, or it needs a password.');

  const entries = new Map<string, { packed: boolean; size: number; at: number }>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== LISTED) break;
    const nameLength = view.getUint16(at + 28, true);
    entries.set(text(at + 46, nameLength), {
      packed: view.getUint16(at + 10, true) !== 0,
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }

  const read = async (name: string) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const from =
      entry.at + 30 + view.getUint16(entry.at + 26, true) + view.getUint16(entry.at + 28, true);
    const content = bytes.slice(from, from + entry.size);
    return entry.packed ? unpack(content) : content;
  };
  const xml = async (name: string) => {
    const content = await read(name);
    if (!content) return null;
    const page = new DOMParser().parseFromString(
      new TextDecoder().decode(content),
      'application/xml'
    );
    if (page.querySelector('parsererror')) throw new Error(`${name} is damaged.`);
    return page;
  };
  const related = async (name: string) => {
    const [, folder, file] = /^(.*\/)?([^/]+)$/.exec(name)!;
    const page = await xml(`${folder ?? ''}_rels/${file}.rels`);
    return new Map(
      all(page, 'Relationship').map((one) => {
        const target = one.getAttribute('Target') ?? '';
        const outside = one.getAttribute('TargetMode') === 'External';
        return [one.getAttribute('Id') ?? '', outside ? target : partName(folder ?? '', target)];
      })
    );
  };
  const main = async () => {
    const start = all(await xml('_rels/.rels'), 'Relationship').find((one) =>
      one.getAttribute('Type')?.endsWith('/officeDocument')
    );
    return partName('', start?.getAttribute('Target') ?? '');
  };
  return { read, xml, related, main };
}

async function unpack(content: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const { readable, writable } = new DecompressionStream('deflate-raw');
  const writer = writable.getWriter();
  // Damaged content also fails where it is read, below.
  writer.write(content).catch(() => {});
  writer.close().catch(() => {});
  const reader = readable.getReader();
  const pieces: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    length += value.length;
    if (length > LONGEST_PART) {
      void reader.cancel();
      throw new Error('This file is too long to show here.');
    }
  }
  const whole = new Uint8Array(length);
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }
  return whole;
}

const partName = (folder: string, target: string) =>
  new URL(target, `file:///${folder}`).pathname.slice(1);

type Around = Document | Element | null | undefined;

export const all = (around: Around, name: string): Element[] =>
  around ? [...around.getElementsByTagNameNS('*', name)] : [];
export const first = (around: Around, name: string): Element | undefined =>
  around?.getElementsByTagNameNS('*', name)[0];
/** The value of an attribute, whatever its file calls the namespace of it. */
export const attribute = (element: Element | undefined, name: string): string =>
  [...(element?.attributes ?? [])].find(({ localName }) => localName === name)?.value ?? '';
