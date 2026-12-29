import { useEffect, useState, type RefObject } from 'react';

/** Appears over selected text, to talk about exactly that passage. */
export function QuoteButton({
  within,
  onQuote,
}: {
  within: RefObject<HTMLElement | null>;
  onQuote: (text: string) => void;
}) {
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    const place = () => {
      const selection = window.getSelection();
      const node = selection?.anchorNode;
      const parent = node instanceof Element ? node : node?.parentElement;
      if (
        !selection?.toString().trim() ||
        !parent?.closest('.b-talk, .b-doc') ||
        !within.current?.contains(parent)
      ) {
        setSpot(null);
        return;
      }
      const { left, width, top } = selection.getRangeAt(0).getBoundingClientRect();
      setSpot({ left: left + width / 2, top: top - 8 });
    };
    const hide = () => setSpot(null);
    document.addEventListener('mouseup', place);
    document.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseup', place);
      document.removeEventListener('scroll', hide, true);
    };
  }, [within]);

  if (!spot) return null;
  return (
    <button
      type="button"
      className="b-quote"
      style={spot}
      onMouseDown={(event) => {
        event.preventDefault();
        const selection = window.getSelection();
        const text = selection?.toString().trim();
        selection?.removeAllRanges();
        setSpot(null);
        if (text) onQuote(text);
      }}
    >
      Ask about this
    </button>
  );
}
