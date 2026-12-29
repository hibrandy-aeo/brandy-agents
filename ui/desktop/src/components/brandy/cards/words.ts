import type { Artifact, ArtifactFile } from '../../../brandy/api';

const KINDS: Record<string, string> = {
  pdf: 'PDF',
  docx: 'Word',
  xlsx: 'Excel',
  pptx: 'PowerPoint',
  html: 'Web page',
  md: 'Text',
  csv: 'Table',
};

const count = (many: number, one: string) => `${many} ${one}${many === 1 ? '' : 's'}`;

const kindOf = ({ type, pages }: ArtifactFile) => {
  const kind = KINDS[type.toLowerCase()] ?? type.toUpperCase();
  return pages ? `${kind}, ${count(pages, 'page')}` : kind;
};

/** What it is, in the words under its title. */
export function describeArtifact({ kind, files }: Artifact): string {
  const [first] = files;
  if (!first) return '';
  if (kind === 'images') {
    const sizes = new Set(
      files.flatMap(({ width, height }) => (width && height ? `${width} × ${height}` : []))
    );
    const [size] = sizes;
    const words = sizes.size > 1 ? `, ${sizes.size} sizes` : size && `, ${size}`;
    return `${count(files.length, 'image')}${words ?? ''}`;
  }
  // The pictures beside a web page only show how it looks.
  if (first.type === 'html') return kindOf(first);
  if (kind === 'video') {
    return first.seconds ? `Video, ${count(Math.round(first.seconds), 'second')}` : 'Video';
  }
  return files.map(kindOf).join(' and ');
}
