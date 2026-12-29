import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LockState } from '../../brandy/api';
import { toastError } from '../../toasts';
import { Btn, Logo } from './ui';

const { lock } = window.electron.brandy;

/** Covers the whole app until Windows Hello says that the user is back. */
export function LockHost() {
  const [state, setState] = useState<LockState>(lock.atStart);
  const [asking, setAsking] = useState(false);
  const told = useRef(false);

  useEffect(() => lock.onChange(setState), []);

  const unlock = useCallback(async () => {
    setAsking(true);
    try {
      setState(await lock.unlock());
    } finally {
      setAsking(false);
    }
  }, []);

  const { locked, lost } = state;
  useEffect(() => {
    document.documentElement.classList.toggle('b-locked', locked);
    if (locked) void unlock();
  }, [locked, unlock]);

  useEffect(() => {
    if (!locked) return;
    const keep = (event: KeyboardEvent) => {
      if (!(event.target as Element).closest?.('.b-lock')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', keep, true);
    return () => window.removeEventListener('keydown', keep, true);
  }, [locked]);

  useEffect(() => {
    if (!lost || told.current) return;
    told.current = true;
    toastError({
      title: 'The app lock is off',
      msg: 'Windows Hello is not set up any more. Set it up again, then turn the lock back on in Settings.',
    });
  }, [lost]);

  if (!locked) return null;
  return createPortal(
    <div className="b-lock" role="dialog" aria-modal="true" aria-label="Brandy Agents is locked">
      <Logo />
      <h1 className="b-h1">Brandy Agents is locked</h1>
      <p className="b-dim">
        {asking ? 'Use Windows Hello to open it.' : 'Your agents go on with their work.'}
      </p>
      <Btn look="ink" autoFocus disabled={asking} onClick={() => void unlock()}>
        Unlock
      </Btn>
    </div>,
    document.body
  );
}
