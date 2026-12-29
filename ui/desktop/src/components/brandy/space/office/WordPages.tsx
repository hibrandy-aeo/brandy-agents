import { useEffect, useRef, useState } from 'react';
import MarkdownContent from '../../../MarkdownContent';
import { readWord, type Piece } from './word';

function Picture({ content }: { content: Blob }) {
  const [address, setAddress] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(content);
    setAddress(next);
    return () => URL.revokeObjectURL(next);
  }, [content]);
  return address && <img src={address} alt="" />;
}

/** The text, tables and pictures of a Word file. Its pages and fonts only Word itself knows. */
export function WordPages({ bytes, onFail }: { bytes: Uint8Array; onFail: () => void }) {
  const [pieces, setPieces] = useState<Piece[] | null>(null);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let current = true;
    readWord(bytes)
      .then((next) => current && setPieces(next))
      .catch((error) => {
        if (!current) return;
        console.error('[Brandy] Could not show a Word file:', error);
        fail.current();
      });
    return () => {
      current = false;
    };
  }, [bytes]);

  if (!pieces) return <p className="b-none b-late">Opening the document</p>;
  if (pieces.length === 0) return <p className="b-none">This document is empty.</p>;
  return (
    <div className="b-doc b-word">
      {pieces.map((piece, index) =>
        'picture' in piece ? (
          <Picture key={index} content={piece.picture} />
        ) : (
          <MarkdownContent key={index} content={piece.markdown} />
        )
      )}
      <p className="b-none b-dim">Word itself may show other fonts and page breaks.</p>
    </div>
  );
}
