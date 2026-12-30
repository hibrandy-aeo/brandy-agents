import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAsks } from '../asks';
import { useDue } from '../reminders/reminders';
import { useAutomationRows } from '../workflows/automationRows';
import { useRuns, useThreadNotes } from '../workflows/store';
import { useBrandNews } from './needs';
import { useStatuses } from './status';

vi.mock('../asks', () => ({ useAsks: vi.fn(() => []) }));
vi.mock('../workflows/automationRows', () => ({
  useAutomationRows: vi.fn(() => ({ results: [] })),
}));
vi.mock('../reminders/reminders', () => ({ useDue: vi.fn(() => []) }));
vi.mock('./status', () => ({ useStatuses: vi.fn(() => new Map()) }));
vi.mock('../workflows/store', () => ({
  NO_BRAND: 'none',
  useRuns: vi.fn(() => []),
  useThreadNotes: vi.fn(() => ({})),
  useSpace: () => ({ chats: { tea: 'tea-main', bikes: 'bikes-main' } }),
}));
vi.mock('../space/here', () => ({
  useHere: () => ({ placeId: 'tea', places: [{ id: 'tea' }, { id: 'bikes' }, { id: 'spring' }] }),
}));

const news = () => Object.fromEntries(renderHook(() => useBrandNews()).result.current);
const returns = <T extends (...args: never[]) => unknown>(hook: T, value: unknown) =>
  vi.mocked(hook).mockReturnValue(value as ReturnType<T>);

describe('what each brand has for the user', () => {
  it('counts a thread once, however many things it waits for', () => {
    returns(useThreadNotes, { a: { brand: 'bikes' } });
    returns(useAsks, [
      { id: '1', sessionId: 'a' },
      { id: '2', sessionId: 'a' },
      { id: '3', sessionId: null },
    ]);
    returns(useRuns, [
      { sessionId: 'a', status: 'waiting' },
      { sessionId: 'b', status: 'done' },
    ]);
    returns(useStatuses, new Map([['bikes-main', { state: 'waiting' }]]));
    expect(news()).toEqual({
      bikes: { waiting: 2, unread: false },
      none: { waiting: 1, unread: false },
    });
  });

  it('counts a reminder that is due, also one whose brand is gone', () => {
    returns(useThreadNotes, {});
    returns(useAsks, []);
    returns(useRuns, []);
    returns(useStatuses, new Map());
    returns(useDue, [{ place: 'tea' }, { place: 'sold' }]);
    expect(news().tea).toEqual({ waiting: 1, unread: false });
    expect(Object.values(news())).toHaveLength(2);
    returns(useDue, []);
  });

  it('counts an automation that stopped, until someone looked at it', () => {
    const stopped = { stopped: 'cloudUsedUp', row: { automation: { brandId: 'tea' } } };
    returns(useAsks, []);
    returns(useRuns, []);
    returns(useStatuses, new Map());
    returns(useThreadNotes, {});
    returns(useAutomationRows, {
      results: [
        { ...stopped, unread: true, session: { sessionId: 'c' } },
        { ...stopped, unread: false, session: { sessionId: 'd' } },
      ],
    });
    expect(news()).toEqual({ tea: { waiting: 1, unread: true } });
  });

  it('only marks what is finished as new', () => {
    returns(useAsks, []);
    returns(useRuns, []);
    returns(useStatuses, new Map());
    returns(useThreadNotes, { a: { brand: 'tea', unread: true }, b: { brand: 'tea' } });
    returns(useAutomationRows, {
      results: [
        { unread: true, session: { sessionId: 'c' }, row: { automation: { brandId: 'bikes' } } },
      ],
    });
    expect(news()).toEqual({
      tea: { waiting: 0, unread: true },
      bikes: { waiting: 0, unread: true },
    });
  });

  it('keeps the news of a project apart from that of its brand', () => {
    returns(useAutomationRows, { results: [] });
    returns(useThreadNotes, { a: { brand: 'spring', unread: true } });
    expect(news()).toEqual({ spring: { waiting: 0, unread: true } });
  });

  it('keeps general chats apart from every brand', () => {
    returns(useAutomationRows, { results: [] });
    returns(useThreadNotes, { a: { brand: 'none', unread: true } });
    expect(news()).toEqual({ none: { waiting: 0, unread: true } });
  });
});
