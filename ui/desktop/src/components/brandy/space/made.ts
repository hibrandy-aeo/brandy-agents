import { useMemo } from 'react';
import type { Artifact, Library } from '../../../brandy/api';
import { languageOfFile } from '../../../utils/codeFiles';
import { NO_BRAND } from '../workflows/store';
import { useGeneralFolder } from './general';
import { useHere } from './here';
import { ownerOf, useArtifacts, useLibrary } from './library';
import { exhibitOfArtifact, exhibitOfFile, type Exhibit } from './stage';

export type MadeKind = 'document' | 'sheet' | 'image' | 'video' | 'page' | 'code';

/** One thing in the library: what an agent made with the app's own tools, or a plain file. */
export interface Made {
  exhibit: Exhibit;
  kind: MadeKind;
  at: number;
  /** The thread it was made in, when that is known. */
  session: string | null;
  /** The brand or project it belongs to. Undefined for what lies outside of their folders. */
  placeId?: string;
  artifact?: Artifact;
}

const KINDS: [MadeKind, RegExp][] = [
  ['document', /\.(pdf|docx|md|markdown)$/i],
  ['sheet', /\.(xlsx|csv)$/i],
  ['image', /\.(png|jpe?g|webp|gif)$/i],
  ['video', /\.(mp4|webm)$/i],
  ['page', /\.html?$/i],
];

/** Undefined for what cannot be shown without another program. */
export const kindOfFile = (name: string): MadeKind | undefined =>
  KINDS.find(([, ending]) => ending.test(name))?.[0] ?? (languageOfFile(name) ? 'code' : undefined);

const kindOfArtifact = ({ kind, files }: Artifact): MadeKind => {
  if (kind === 'images') return 'image';
  if (kind === 'video') return 'video';
  return kindOfFile(files[0].name) ?? 'document';
};

export function madeFrom(
  artifacts: Artifact[],
  files: Library['files'],
  places: { id: string; dir: string }[]
): Made[] {
  const known = new Set(artifacts.flatMap((artifact) => artifact.files.map(({ path }) => path)));
  const plain = files.flatMap((file): Made[] => {
    const kind = kindOfFile(file.name);
    if (!kind || known.has(file.path)) return [];
    return [
      {
        exhibit: exhibitOfFile(file),
        kind,
        at: file.changedAt,
        session: null,
        placeId: file.brandId || undefined,
      },
    ];
  });
  return [
    ...artifacts.map((artifact): Made => ({
      exhibit: exhibitOfArtifact(artifact),
      kind: kindOfArtifact(artifact),
      at: artifact.madeAt,
      session: artifact.session,
      placeId: ownerOf(artifact.files[0].path, places),
      artifact,
    })),
    ...plain,
  ].sort((a, b) => b.at - a.at);
}

/** Everything in the folders of all brands and projects that the app can show, newest first. */
export function useMade(): Made[] {
  const { brand, places } = useHere();
  const general = useGeneralFolder();
  const artifacts = useArtifacts();
  const { library } = useLibrary();
  return useMemo(
    () =>
      madeFrom(
        artifacts,
        library?.files ?? [],
        brand && general ? [...places, { id: NO_BRAND, dir: general }] : places
      ),
    [artifacts, library, places, brand, general]
  );
}

/** That of the brand or project on screen. What lies outside of all folders shows in the brands. */
export function useMadeHere(): Made[] {
  const { place, project } = useHere();
  return useMade().filter(({ placeId }) => (placeId || project ? placeId === place?.id : true));
}
