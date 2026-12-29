import { all, attribute, first, openParts } from './parts';

/** A piece of a Word document: Markdown for its text, lists and tables, or a picture. */
export type Piece = { markdown: string } | { picture: Blob };

interface Style {
  name: string;
  list?: Element;
}

const PICTURES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

const plain = (text: string) => text.replace(/[\\`*_{}[\]<>#+~|$]/g, '\\$&');
/** "1. January" at the start of a paragraph is no list. */
const notAList = (text: string) =>
  text.replace(/^(\s*\d+)([.)])(\s)/, '$1\\$2$3').replace(/^(\s*)-/, '$1\\-');

const childrenOf = (element: Element): Element[] =>
  [...element.children].flatMap((child) =>
    ['sdt', 'sdtContent', 'smartTag', 'ins'].includes(child.localName) ? childrenOf(child) : [child]
  );

const isOn = (settings: Element | undefined, name: string) => {
  const mark = first(settings, name);
  return !!mark && !/^(0|false|none|off)$/.test(attribute(mark, 'val'));
};

export async function readWord(bytes: Uint8Array): Promise<Piece[]> {
  const parts = openParts(bytes);
  const name = await parts.main();
  const body = first(await parts.xml(name), 'body');
  if (!body) throw new Error('This is not a Word document.');
  const related = await parts.related(name);
  const styles = new Map<string, Style>(
    all(await parts.xml('word/styles.xml'), 'style').map((style) => [
      attribute(style, 'styleId'),
      {
        name: attribute(first(style, 'name'), 'val').toLowerCase(),
        list: first(style, 'numPr'),
      },
    ])
  );
  const numbering = await parts.xml('word/numbering.xml');
  const levels = new Map(
    all(numbering, 'abstractNum').map((one) => [attribute(one, 'abstractNumId'), all(one, 'lvl')])
  );
  const lists = new Map(
    all(numbering, 'num').map((one) => [
      attribute(one, 'numId'),
      levels.get(attribute(first(one, 'abstractNumId'), 'val')) ?? [],
    ])
  );
  const counted = new Map<string, number[]>();

  const marked = (text: string, mark: string) => {
    const [, before, words, after] = /^(\s*)(.*?)(\s*)$/s.exec(text)!;
    return words ? `${before}${mark}${words}${mark}${after}` : text;
  };

  /** The words of a paragraph. Pictures in it are kept for after it. */
  const inline = (element: Element, pictures: string[]): string => {
    let text = '';
    let bold = '';
    const flush = () => {
      text += marked(bold, '**');
      bold = '';
    };
    for (const child of childrenOf(element)) {
      if (child.localName === 'hyperlink') {
        flush();
        const target = related.get(attribute(child, 'id'));
        const words = inline(child, pictures);
        text += target && words.trim() ? `[${words}](<${target}>)` : words;
      } else if (child.localName === 'r') {
        const settings = first(child, 'rPr');
        if (isOn(settings, 'vanish')) continue;
        let words = '';
        for (const part of childrenOf(child)) {
          if (part.localName === 't') words += plain(part.textContent ?? '');
          else if (part.localName === 'tab') words += ' ';
          else if (part.localName === 'br' && attribute(part, 'type') !== 'page') words += '\n';
          else if (['drawing', 'pict', 'object'].includes(part.localName)) {
            pictures.push(...all(part, 'blip').map((one) => attribute(one, 'embed')));
          }
        }
        words = isOn(settings, 'i') ? marked(words, '*') : words;
        if (isOn(settings, 'b')) bold += words;
        else {
          flush();
          text += words;
        }
      }
    }
    flush();
    return text;
  };

  const numberOf = (id: string, depth: number) => {
    const numbers = counted.get(id) ?? [];
    numbers.length = depth + 1;
    numbers[depth] =
      (numbers[depth] ??
        Number(attribute(first(lists.get(id)?.[depth], 'start'), 'val') || 1) - 1) + 1;
    counted.set(id, numbers);
    return numbers[depth];
  };

  const pieces: Piece[] = [];
  let markdown = '';
  let inList = false;
  const add = (text: string, item: boolean) => {
    if (markdown) markdown += item && inList ? '\n' : '\n\n';
    markdown += text;
    inList = item;
  };
  const addPictures = async (ids: string[]) => {
    for (const id of ids) {
      const file = related.get(id) ?? '';
      const type = PICTURES[file.split('.').pop()?.toLowerCase() ?? ''];
      const content = type && (await parts.read(file));
      if (!content) continue;
      if (markdown) pieces.push({ markdown });
      markdown = '';
      pieces.push({ picture: new Blob([new Uint8Array(content)], { type }) });
    }
  };

  const paragraph = (element: Element, pictures: string[]) => {
    const settings = first(element, 'pPr');
    const style = styles.get(attribute(first(settings, 'pStyle'), 'val'));
    const text = inline(element, pictures).trim();
    if (!text) return;
    const level = /^heading ([1-6])$/.exec(style?.name ?? '')?.[1];
    const list = first(settings, 'numPr') ?? style?.list;
    const id = attribute(first(list, 'numId'), 'val');
    if (level || style?.name === 'title') {
      add(
        `${'#'.repeat(Number(level ?? 1))} ${text.replace(/\n/g, ' ').replace(/\*\*/g, '')}`,
        false
      );
    } else if (lists.has(id)) {
      // Word also has styles such as "List Bullet 2", which are a list of their own.
      const byName = Number(/^list \w+ ([2-9])$/.exec(style?.name ?? '')?.[1] ?? 1) - 1;
      const depth = Number(attribute(first(list, 'ilvl'), 'val') || 0) + byName;
      const kind = attribute(first(lists.get(id)?.[depth - byName], 'numFmt'), 'val');
      const mark = kind === 'bullet' || kind === 'none' ? '-' : `${numberOf(id, depth)}.`;
      const indent = '    '.repeat(depth);
      add(`${indent}${mark} ${text.replace(/\n/g, `  \n${indent}   `)}`, true);
    } else add(notAList(text).replace(/\n/g, '  \n'), false);
  };

  const cellText = (cell: Element, pictures: string[]): string =>
    childrenOf(cell)
      .map((child) => {
        if (child.localName === 'p') return inline(child, pictures).trim().replace(/\n/g, '<br>');
        if (child.localName !== 'tbl') return '';
        return all(child, 'tc')
          .map((inner) => cellText(inner, pictures))
          .join('<br>');
      })
      .filter(Boolean)
      .join('<br>');

  const table = (element: Element, pictures: string[]) => {
    const rows = childrenOf(element)
      .filter(({ localName }) => localName === 'tr')
      .map((row) =>
        childrenOf(row)
          .filter(({ localName }) => localName === 'tc')
          .flatMap((cell) => {
            const wide = Number(attribute(first(first(cell, 'tcPr'), 'gridSpan'), 'val') || 1);
            return [cellText(cell, pictures), ...Array<string>(Math.max(0, wide - 1)).fill('')];
          })
      );
    const width = Math.max(0, ...rows.map((row) => row.length));
    if (width === 0) return;
    const line = (row: string[]) =>
      `| ${Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ')} |`;
    const [head, ...others] = rows;
    add([line(head), `|${' --- |'.repeat(width)}`, ...others.map(line)].join('\n'), false);
  };

  for (const element of childrenOf(body)) {
    const pictures: string[] = [];
    if (element.localName === 'p') paragraph(element, pictures);
    if (element.localName === 'tbl') table(element, pictures);
    await addPictures(pictures);
  }
  if (markdown) pieces.push({ markdown });
  return pieces;
}
