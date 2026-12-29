import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { cn } from '../../../utils';
import { languageCalled, languageTitle } from '../../../utils/codeFiles';
import { useAppearance } from '../appearance';
import { Icon } from '../ui';

/** Coloring much more than this makes the window stand still. */
const MOST_COLORED = 150_000;
const COPIED_MS = 2000;

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };
  return (
    <button type="button" className="b-code-copy" aria-label="Copy the code" onClick={copy}>
      <Icon name={copied ? 'check' : 'copy'} className="b-s" />
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

/** Code with the colors of its language and numbered lines. */
export const CodeView = memo(function CodeView({
  code,
  language,
  title,
  whole = false,
  actions,
}: {
  code: string;
  language: string;
  /** In place of the language. */
  title?: string;
  /** Fills the room it gets, as the one thing in it. */
  whole?: boolean;
  /** More buttons beside Copy. */
  actions?: ReactNode;
}) {
  const { codeWraps } = useAppearance();
  const called = languageCalled(language);
  const shown = code.replace(/\n$/, '');
  const oneLine = !shown.includes('\n');

  const lines = useMemo(
    () =>
      shown.length > MOST_COLORED ? (
        <code>{shown}</code>
      ) : (
        <SyntaxHighlighter
          language={called}
          useInlineStyles={false}
          codeTagProps={{ className: `language-${called}` }}
          PreTag="div"
          showLineNumbers={!oneLine}
          wrapLines={codeWraps || called === 'diff'}
          lineNumberStyle={{ minWidth: `${String(shown.split('\n').length).length + 2}ch` }}
        >
          {shown}
        </SyntaxHighlighter>
      ),
    [called, shown, codeWraps, oneLine]
  );

  return (
    <div
      className={cn('b-code', whole && 'b-whole', codeWraps && 'b-wraps')}
      data-language={called}
      dir="ltr"
    >
      <div className="b-code-h">
        <span>{title ?? languageTitle(called)}</span>
        <CopyCode code={code} />
        {actions}
      </div>
      <div className="b-code-in">{lines}</div>
    </div>
  );
});
