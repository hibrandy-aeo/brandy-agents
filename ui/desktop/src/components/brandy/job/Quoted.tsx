import { Icon, IconBtn } from '../ui';

const LONGEST = 600;

/** A passage in front of an answer to it. A model that wrote a long one already knows the rest. */
export function withQuote(quote: string | null, text: string, known = true): string {
  if (!quote || !text) return text;
  const passage = known && quote.length > LONGEST ? `${quote.slice(0, LONGEST).trimEnd()}…` : quote;
  const lines = passage.split('\n').map((line) => `> ${line}`.trimEnd());
  return `${lines.join('\n')}\n\n${text}`;
}

/** What the next message is about, above the text the user types. */
export function Quoted({ text, onRemove }: { text: string; onRemove: () => void }) {
  return (
    <div className="b-quoted">
      <Icon name="reply" className="b-s" />
      <p>{text}</p>
      <IconBtn icon="x" label="Don't reply to this" onClick={onRemove} />
    </div>
  );
}
