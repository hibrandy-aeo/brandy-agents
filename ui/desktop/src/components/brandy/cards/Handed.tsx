import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../../utils';
import MarkdownContent from '../../MarkdownContent';
import type { ThreadNews } from '../threads/update';
import { Face, Icon } from '../ui';

/** What the main chat or another thread wrote here. It is not the user who says it. */
export function FromTeam({ text, thread }: { text: string; thread?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  // The text is drawn after this part is on the page, and later in a chat that is not in view.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element?.firstElementChild || open) return;
    const watch = new ResizeObserver(() =>
      setLong(element.scrollHeight > element.clientHeight + 4)
    );
    watch.observe(element.firstElementChild);
    return () => watch.disconnect();
  }, [open]);
  return (
    <div className="b-handed">
      <p className="b-speaker">
        {thread ? <Icon name="threads" /> : <Face agent="" className="b-sm" />}
        <b>{thread ?? 'Brandy'}</b>
        <small>{thread ? 'from another thread' : 'from the main chat'}</small>
      </p>
      <div ref={box} className={cn(!open && 'b-clamped', !open && long && 'b-fades')}>
        <div>
          <MarkdownContent content={text} />
        </div>
      </div>
      {(long || open) && (
        <button type="button" className="b-link" onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  );
}

const headline = ([first, ...others]: ThreadNews[]) => {
  const title = `“${first.title || 'A thread'}”`;
  if (others.length === 0) return `${title} is done`;
  return `${title} and ${others.length} more ${others.length === 1 ? 'thread' : 'threads'} are done`;
};

/** Threads came back with their results, which is why the main chat speaks up. */
export function ThreadsDone({ news }: { news: ThreadNews[] }) {
  if (news.length === 0) return null;
  return <p className="b-nudge">{headline(news)}</p>;
}
