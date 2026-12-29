import { useEffect, useState } from 'react';
import type { Artifact } from '../../../brandy/api';
import { fileAddress } from '../../../brandy/fileAddress';
import { cn } from '../../../utils';
import { Icon } from '../ui';
import type { Made } from './made';

const PICTURES = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i;
export const isPicture = (name: string) => PICTURES.test(name);

/** A small picture of a file. One that has none, or was moved, shows a sheet of paper with its kind. */
export function FileFace({
  path,
  name,
  version,
  className,
}: {
  path: string;
  name: string;
  version?: number;
  className?: string;
}) {
  const [missing, setMissing] = useState('');
  if (isPicture(path) && missing !== path) {
    return (
      <img
        className={cn('b-face-pic', className)}
        src={fileAddress(path, version)}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setMissing(path)}
      />
    );
  }
  const kind = /\.([^.]{1,5})$/.exec(name)?.[1] ?? '';
  return (
    <span className={cn('b-face-doc', className)} aria-hidden="true">
      {kind ? kind.toUpperCase() : <Icon name="file" />}
    </span>
  );
}

export function ArtifactFace({ artifact, className }: { artifact: Artifact; className?: string }) {
  const picture = artifact.preview || artifact.files.find(({ path }) => isPicture(path))?.path;
  const [first] = artifact.files;
  return (
    <FileFace
      path={picture ?? first?.path ?? ''}
      name={first?.name ?? ''}
      version={artifact.madeAt}
      className={className}
    />
  );
}

const TEXTS = /\.(md|markdown|csv)$/i;
/** As much of a text as a card has room for. */
const GLIMPSE = 700;
const glimpses = new Map<string, Promise<string>>();

const glimpseOf = (path: string, version: number): Promise<string> => {
  const key = `${path} ${version}`;
  const known = glimpses.get(key);
  if (known) return known;
  const reading = window.electron.brandy.files
    .read(path)
    .then((content) => (content.kind === 'text' ? content.text.slice(0, GLIMPSE) : ''))
    .catch(() => '');
  glimpses.set(key, reading);
  return reading;
};

const plainWords = (text: string) => text.replace(/^#+\s*|[*_`|]|^-{3,}$/gm, '').trim();

/** The first lines of a text, in small, like a page seen from afar. */
function TextFace({ path, name, version }: { path: string; name: string; version: number }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void glimpseOf(path, version).then((next) => current && setText(plainWords(next)));
    return () => {
      current = false;
    };
  }, [path, version]);
  if (text === '') return <FileFace path={path} name={name} />;
  return (
    <span className="b-face-text" aria-hidden="true">
      {text}
    </span>
  );
}

export function MadeFace({ made, large }: { made: Made; large?: boolean }) {
  const [first] = made.exhibit.files;
  if (made.artifact) return <ArtifactFace artifact={made.artifact} />;
  if (large && TEXTS.test(first.name)) {
    return <TextFace path={first.path} name={first.name} version={made.at} />;
  }
  return <FileFace path={first.path} name={first.name} version={made.at} />;
}
