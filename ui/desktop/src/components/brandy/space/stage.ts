import { createContext, useContext } from 'react';
import type { Artifact, ArtifactFile } from '../../../brandy/api';
import { live } from '../live';

/** One thing to look at in large: a file, or everything that was made in one go. */
export interface Exhibit {
  id: string;
  title: string;
  files: ArtifactFile[];
}

export interface StageState {
  /** The thread it stands beside, or null for the main chat. */
  thread: string | null;
  /** Empty while the user still has to choose what to see. */
  exhibits: Exhibit[];
  at: number;
}

const stage = live<StageState | null>(null, () => () => {});

export const useStage = stage.useValue;
export const closeStage = () => stage.set(null);

export function moveStage(at: number): void {
  const current = stage.get();
  if (current && at >= 0 && at < current.exhibits.length) stage.set({ ...current, at });
}

export function openStage(thread: string | null, exhibits: Exhibit[], id: string): void {
  const at = exhibits.findIndex((exhibit) => exhibit.id === id);
  stage.set({ thread, exhibits, at: Math.max(0, at) });
}

export const openShelf = (thread: string) => stage.set({ thread, exhibits: [], at: 0 });

export const exhibitOfArtifact = ({ id, title, files }: Artifact): Exhibit => ({
  id,
  title,
  files,
});

const extension = (name: string) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? '';

export const exhibitOfFile = ({ path, name }: { path: string; name: string }): Exhibit => ({
  id: path,
  title: name,
  files: [{ path, name, type: extension(name) }],
});

/** Where the open document of a chat is drawn: beside it, outside of its own column. */
export const StageRoom = createContext<HTMLElement | null>(null);
export const useStageRoom = () => useContext(StageRoom);

/** The chats whose document is open. */
const papers = live<ReadonlySet<string>>(new Set(), () => () => {});
export const usePapers = papers.useValue;

export function setPaperOpen(sessionId: string, open: boolean): void {
  if (papers.get().has(sessionId) === open) return;
  const next = new Set(papers.get());
  if (open) next.add(sessionId);
  else next.delete(sessionId);
  papers.set(next);
}
