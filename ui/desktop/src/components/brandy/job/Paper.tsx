import { useEffect, useRef, useState } from 'react';
import { toastError, toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import MarkdownContent from '../../MarkdownContent';
import { IconBtn } from '../ui';
import { cleanHtml, copyRich } from './copy';
import { headingOf, type JobDocument } from './documents';

const COPIED_MS = 1800;

/** The finished work, on a page of its own beside the conversation. */
export function Paper({
  document,
  writing = false,
  onClose,
}: {
  document: JobDocument;
  /** The agent is still writing this text. */
  writing?: boolean;
  onClose: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const { text, title, messageId } = document;

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
    setCopied(false);
  }, [messageId]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const save = async () => {
    try {
      const path = await window.electron.brandy.files.save({
        title: headingOf(text) ?? title,
        text,
        html: cleanHtml(body.current!),
      });
      if (path) toastSuccess({ title: 'Saved', msg: path });
    } catch (error) {
      toastError({
        title: 'Could not save it',
        msg: errorMessage(error, 'Try another folder.'),
      });
    }
  };

  return (
    <section className="b-paper" aria-label={title}>
      <div className="b-paper-h">
        <b>{title}</b>
        {writing && <i className="b-run-dots" aria-label="Still writing" />}
        <span className="b-grow" />
        <IconBtn
          icon={copied ? 'check' : 'copy'}
          label={copied ? 'Copied' : 'Copy the text'}
          disabled={writing}
          onClick={() => void copyRich(text, body.current).then(() => setCopied(true))}
        />
        <IconBtn
          icon="download"
          label="Save as PDF or text"
          disabled={writing}
          onClick={() => void save()}
        />
        <IconBtn icon="x" label="Close the document" onClick={onClose} />
      </div>
      <div className="b-paper-b" ref={scroller}>
        <div className="b-doc" ref={body}>
          <MarkdownContent content={text} />
        </div>
      </div>
    </section>
  );
}
