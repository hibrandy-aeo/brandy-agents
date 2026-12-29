import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppEvents } from '../../../constants/events';
import { noteThread, readThreadNotes } from '../workflows/store';
import { forgetNews, noteStopped, setShownChats, useNewSince, useStatus } from './status';
import type { ThreadNote } from './types';

let notes: Record<string, ThreadNote> = {};
vi.mock('../workflows/store', () => ({ readThreadNotes: vi.fn(), noteThread: vi.fn() }));

const tell = (sessionId: string, streamState: string, waiting = false) =>
  act(() => {
    window.dispatchEvent(
      new CustomEvent(AppEvents.SESSION_STATUS_UPDATE, {
        detail: { sessionId, streamState, waiting },
      })
    );
  });

describe('status of threads', () => {
  beforeEach(() => {
    notes = {};
    vi.mocked(readThreadNotes).mockImplementation(async () => notes);
    vi.mocked(noteThread).mockImplementation(async (id, change) => {
      notes = { ...notes, [id]: { ...notes[id], ...change } };
    });
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    setShownChats([]);
  });

  it('keeps the time it began while it waits for the user', () => {
    const { result } = renderHook(() => useStatus('a'));
    tell('a', 'streaming');
    const { since } = result.current!;
    tell('a', 'streaming', true);
    expect(result.current).toMatchObject({ state: 'waiting', since });
  });

  it('marks where the news began when a chat finished out of sight', async () => {
    const { result } = renderHook(() => useNewSince('b'));
    tell('b', 'streaming');
    tell('b', 'idle');
    await waitFor(() => expect(notes.b?.unread).toBe(true));
    const began = notes.b.newSince!;
    tell('b', 'streaming');
    tell('b', 'idle');
    await waitFor(() => expect(noteThread).toHaveBeenCalledTimes(6));
    expect(notes.b.newSince).toBe(began);

    act(() => setShownChats(['b']));
    await waitFor(() => expect(result.current).toBe(began));
    expect(notes.b.unread).toBe(false);
    act(() => forgetNews('b'));
    expect(result.current).toBeUndefined();
  });

  it('counts as stopped until it works again', async () => {
    tell('d', 'streaming');
    await noteStopped('d');
    tell('d', 'idle');
    expect(notes.d.stopped).toBe(true);
    tell('d', 'streaming');
    await waitFor(() => expect(notes.d.stopped).toBe(false));
  });

  it('keeps which run of the app works on it until it is done', async () => {
    Object.assign(window, { appConfig: { get: () => 'now' } });
    tell('e', 'streaming');
    await waitFor(() => expect(notes.e.run).toBe('now'));
    tell('e', 'idle');
    await waitFor(() => expect(notes.e.run).toBeUndefined());
  });

  it('has no news for a chat on screen', async () => {
    setShownChats(['c']);
    tell('c', 'streaming');
    tell('c', 'idle');
    await Promise.resolve();
    expect(notes.c.unread).toBeUndefined();
  });
});
