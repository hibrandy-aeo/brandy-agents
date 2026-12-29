import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import debounce from 'lodash/debounce';
import { Icon, IconBtn } from '../brandy/ui';

interface SearchBarProps {
  inputRef: RefObject<HTMLInputElement>;
  initialSearchTerm: string;
  results: { count: number; currentIndex: number } | null;
  onSearch: (term: string) => void;
  onNavigate: (direction: 'next' | 'prev') => void;
  onClose: () => void;
}

const SHORTEST = 2;

/** Finds words in the open job. */
export default function SearchBar({
  inputRef,
  initialSearchTerm,
  results,
  onSearch,
  onNavigate,
  onClose,
}: SearchBarProps) {
  const [term, setTerm] = useState(initialSearchTerm);
  const search = useRef(debounce(onSearch, 200));

  useEffect(() => {
    const pending = search.current;
    inputRef.current?.focus();
    return () => pending.cancel();
  }, [inputRef]);

  useEffect(() => {
    if (!initialSearchTerm) return;
    setTerm(initialSearchTerm);
    search.current(initialSearchTerm);
  }, [initialSearchTerm]);

  const change = (value: string) => {
    setTerm(value);
    search.current(value.length < SHORTEST ? '' : value);
  };
  const move = (direction: 'next' | 'prev') => {
    inputRef.current?.focus();
    if (results) onNavigate(direction);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey)) {
      event.preventDefault();
      move('prev');
    } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
      event.preventDefault();
      move('next');
    }
  };

  return (
    <div className="b-findbar" role="search">
      <div className="b-searchbox">
        <Icon name="search" />
        <input
          ref={inputRef}
          id="search-input"
          aria-label="Find in this conversation"
          placeholder="Find in this conversation"
          value={term}
          onChange={(event) => change(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <span role="status">
          {results
            ? `${results.currentIndex} of ${results.count}`
            : term.length >= SHORTEST && 'Not found'}
        </span>
        <IconBtn icon="up" label="Previous" disabled={!results} onClick={() => move('prev')} />
        <IconBtn icon="down" label="Next" disabled={!results} onClick={() => move('next')} />
        <IconBtn icon="x" label="Close" onClick={onClose} />
      </div>
    </div>
  );
}
