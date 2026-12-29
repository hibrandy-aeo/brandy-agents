import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerAddress from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { cn } from '../../../utils';

const MAX_SHARPNESS = 2;
/** Pages this far outside of the view are drawn ahead. */
const AHEAD = '800px';

async function openPdf(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerAddress;
  // The reader takes the bytes away from us, and the same file may be opened again.
  return pdfjs.getDocument({ data: bytes.slice() });
}

function PdfPage({ pdf, number, width }: { pdf: PDFDocumentProxy; number: number; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(Math.SQRT2);

  useEffect(() => {
    const observer = new window.IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      rootMargin: AHEAD,
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near || width === 0) return;
    let stop = () => {};
    let stopped = false;
    void (async () => {
      const page = await pdf.getPage(number);
      if (stopped || !canvas.current) return;
      const plain = page.getViewport({ scale: 1 });
      const sharpness = Math.min(window.devicePixelRatio || 1, MAX_SHARPNESS);
      const viewport = page.getViewport({ scale: (width / plain.width) * sharpness });
      setRatio(plain.height / plain.width);
      canvas.current.width = Math.round(viewport.width);
      canvas.current.height = Math.round(viewport.height);
      const drawing = page.render({ canvas: canvas.current, viewport });
      stop = () => drawing.cancel();
      // Being cancelled is how a page that scrolled away ends.
      await drawing.promise.catch(() => {});
    })();
    return () => {
      stopped = true;
      stop();
    };
  }, [pdf, number, near, width]);

  return (
    <div ref={box} className="b-pdf-page" style={{ aspectRatio: `1 / ${ratio}` }}>
      {near && <canvas ref={canvas} role="img" aria-label={`Page ${number}`} />}
    </div>
  );
}

export function PdfPages({ bytes, onFail }: { bytes: Uint8Array; onFail: () => void }) {
  const room = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(room.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let current = true;
    const task = openPdf(bytes);
    task
      .then((loading) => loading.promise)
      .then((next) => current && setPdf(next))
      .catch((error) => {
        if (!current) return;
        console.error('[Brandy] Could not show a PDF:', error);
        fail.current();
      });
    return () => {
      current = false;
      void task.then((loading) => loading.destroy()).catch(() => {});
    };
  }, [bytes]);

  return (
    <div ref={room} className={cn('b-pdf', !pdf && 'b-loading')}>
      {pdf &&
        Array.from({ length: pdf.numPages }, (_, index) => (
          <PdfPage key={index} pdf={pdf} number={index + 1} width={width} />
        ))}
    </div>
  );
}
