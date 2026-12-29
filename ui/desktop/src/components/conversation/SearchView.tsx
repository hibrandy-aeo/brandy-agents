import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import SearchBar from './SearchBar';
import { SearchHighlighter } from '../../utils/searchHighlighter';

interface Results {
  currentIndex: number;
  count: number;
}

const firstOf = (count: number): Results | null => (count > 0 ? { currentIndex: 1, count } : null);

/** Finds words in what it holds: Ctrl+F or ⌘F, or Find in the Mac menu. */
export function SearchView({
  enabled = true,
  children,
}: {
  /** Two conversations can be on screen, and only one of them may answer. */
  enabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [initialTerm, setInitialTerm] = useState('');
  const [results, setResults] = useState<Results | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const highlighter = useRef<SearchHighlighter | null>(null);

  const clear = useCallback(() => {
    highlighter.current?.clearHighlights();
    highlighter.current?.destroy();
    highlighter.current = null;
    setResults(null);
  }, []);
  useEffect(() => () => highlighter.current?.destroy(), []);

  const search = useCallback(
    (term: string) => {
      clear();
      if (!term || !container.current) return;
      const current = new SearchHighlighter(container.current, (count) => {
        if (highlighter.current === current) setResults(firstOf(count));
      });
      highlighter.current = current;
      const { length } = current.highlight(term, false);
      setResults(firstOf(length));
      if (length > 0) current.setCurrentMatch(0, true);
    },
    [clear]
  );

  const move = (direction: 'next' | 'prev') => {
    if (!results || !highlighter.current) return;
    const { currentIndex, count } = results;
    const step = direction === 'next' ? 1 : count - 1;
    const index = (currentIndex - 1 + step) % count;
    setResults({ count, currentIndex: index + 1 });
    highlighter.current.setCurrentMatch(index, true);
  };

  // Other open jobs stay mounted behind this one, and only the visible one may answer.
  const commands = useRef({ find: () => {}, move, useSelection: () => {} });
  const isShown = () => enabled && (container.current?.checkVisibility() ?? false);
  commands.current = {
    find: () => {
      if (!isShown()) return;
      setOpen(true);
      input.current?.focus();
      input.current?.select();
    },
    move: (direction) => {
      if (open && isShown()) move(direction);
    },
    useSelection: () => {
      const selection = window.getSelection()?.toString().trim();
      if (selection && isShown()) setInitialTerm(selection);
    },
  };

  useEffect(() => {
    const isMac = window.electron.platform === 'darwin';
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(isMac ? event.metaKey : event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'f' && !event.shiftKey) {
        event.preventDefault();
        commands.current.find();
      } else if (isMac && key === 'g') {
        event.preventDefault();
        commands.current.move(event.shiftKey ? 'prev' : 'next');
      } else if (isMac && key === 'e' && event.target !== input.current) {
        event.preventDefault();
        commands.current.useSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const stops = [
      window.electron.on('find-command', () => commands.current.find()),
      window.electron.on('find-next', () => commands.current.move('next')),
      window.electron.on('find-previous', () => commands.current.move('prev')),
      window.electron.on('use-selection-find', () => commands.current.useSelection()),
    ];
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stops.forEach((stop) => stop());
    };
  }, []);

  return (
    <div ref={container} className="search-container">
      {open && (
        <SearchBar
          inputRef={input as React.RefObject<HTMLInputElement>}
          initialSearchTerm={initialTerm}
          results={results}
          onSearch={search}
          onNavigate={move}
          onClose={() => {
            setOpen(false);
            clear();
          }}
        />
      )}
      {children}
    </div>
  );
}
