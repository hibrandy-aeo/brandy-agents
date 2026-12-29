import { useEffect, useState, type RefObject } from 'react';
import type { ScrollAreaHandle } from '../../ui/scroll-area';
import { isCalm } from '../appearance';
import { Icon } from '../ui';

/** The way back up to the first message the user has not read, while it is out of sight. */
export function JumpToNew({
  scroll,
  newSince,
}: {
  scroll: RefObject<ScrollAreaHandle | null>;
  newSince: number | undefined;
}) {
  const [above, setAbove] = useState(false);

  useEffect(() => {
    const room = scroll.current?.viewportRef.current;
    const line = room?.querySelector('.b-newline');
    if (!line) return;
    const observer = new window.IntersectionObserver(
      ([{ isIntersecting, boundingClientRect, rootBounds }]) =>
        setAbove(!isIntersecting && boundingClientRect.top < (rootBounds?.top ?? 0)),
      { root: room }
    );
    observer.observe(line);
    return () => {
      observer.disconnect();
      setAbove(false);
    };
  }, [scroll, newSince]);

  if (!above) return null;
  const go = () =>
    scroll.current?.viewportRef.current
      ?.querySelector('.b-newline')
      ?.scrollIntoView({ block: 'start', behavior: isCalm() ? 'auto' : 'smooth' });
  return (
    <div className="b-jump b-up">
      <button type="button" onClick={go}>
        <Icon name="up" className="b-s" />
        New messages
      </button>
    </div>
  );
}

/** The way down to the end, for a user who reads further up. */
export function JumpToEnd({ fresh, onGo }: { fresh: boolean; onGo: () => void }) {
  return (
    <div className="b-jump">
      <button
        type="button"
        onClick={onGo}
        aria-label={fresh ? undefined : 'Go to the end'}
        title="Go to the end"
      >
        <Icon name="up" className="b-s" />
        {fresh && 'New messages'}
      </button>
    </div>
  );
}
