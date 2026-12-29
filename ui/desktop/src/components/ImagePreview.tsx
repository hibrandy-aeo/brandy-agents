import { useState } from 'react';

/** A picture in a message: small at first, a click makes it larger. */
export default function ImagePreview({ src }: { src: string }) {
  const [large, setLarge] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) return <p className="b-dim">This picture cannot be shown</p>;
  return (
    <button
      type="button"
      className={large ? 'b-pic b-large' : 'b-pic'}
      aria-label={large ? 'Make the picture smaller' : 'Make the picture larger'}
      aria-expanded={large}
      onClick={() => setLarge(!large)}
    >
      <img src={src} alt="" onError={() => setFailed(true)} />
    </button>
  );
}
