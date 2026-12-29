import type { Made, MadeKind } from '../space/made';
import type { ThreadItem } from '../threads/useThreads';

export interface LibraryItem {
  id: string;
  title: string;
  at: number;
  made?: Made;
  thread?: ThreadItem;
}

export function inLibrary({
  made,
  threads,
  words,
  found,
  kind,
  placeId,
}: {
  made: Made[];
  threads: ThreadItem[];
  words: string;
  /** Threads in which the engine found the words. */
  found: ReadonlySet<string>;
  kind: MadeKind | null;
  placeId: string | null;
}): LibraryItem[] {
  const has = (text: string) => text.toLowerCase().includes(words.toLowerCase());
  const isWanted = (owner?: string) => !placeId || owner === placeId;
  return [
    ...made
      .filter((item) => isWanted(item.placeId) && (!kind || item.kind === kind))
      .map((item) => ({ id: item.exhibit.id, title: item.exhibit.title, at: item.at, made: item }))
      .filter(({ title }) => has(title)),
    ...threads
      .filter((thread) => isWanted(thread.placeId))
      .filter(({ id, title, agent }) => found.has(id) || has(`${title} ${agent}`))
      .map((thread) => ({ id: thread.id, title: thread.title, at: thread.at, thread })),
  ].sort((a, b) => b.at - a.at);
}
