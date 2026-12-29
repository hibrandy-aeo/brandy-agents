import { useMemo } from 'react';
import { useArtifacts } from '../space/library';
import { WEB_SEARCH } from '../tools/webSearch';
import { ArtifactCards } from './ArtifactCards';
import type { TurnCards } from './cards';
import { OfferCard } from './OfferCard';
import { SearchOffer } from './SearchOffer';
import { TaskCards } from './TaskCards';
import { ThreadCards } from './ThreadCards';

export const hasCards = ({ threads, tasks, artifacts, fromThreads, offer }: TurnCards) =>
  !!offer || [threads, tasks, artifacts, fromThreads].some((list) => list.length > 0);

/** Everything that came out of one thing the user asked, under the answer. */
export function TurnEnd({
  cards,
  sessionId,
  busy,
  append,
}: {
  cards: TurnCards;
  sessionId: string;
  busy: boolean;
  append?: (text: string) => void;
}) {
  const all = useArtifacts();
  const { threads, tasks, artifacts, fromThreads, offer } = cards;
  const files = useMemo(
    () => [...artifacts, ...all.filter(({ id }) => fromThreads.includes(id)).reverse()],
    [artifacts, all, fromThreads]
  );
  return (
    <div className="b-row b-turnend">
      {threads.length > 0 && <ThreadCards threads={threads} />}
      {files.length > 0 && <ArtifactCards artifacts={files} sessionId={sessionId} />}
      {tasks.length > 0 && <TaskCards tasks={tasks} />}
      {offer?.services.includes(WEB_SEARCH) ? (
        <SearchOffer why={offer.why} busy={busy} append={append} />
      ) : (
        offer && <OfferCard offer={offer} sessionId={sessionId} busy={busy} append={append} />
      )}
    </div>
  );
}
