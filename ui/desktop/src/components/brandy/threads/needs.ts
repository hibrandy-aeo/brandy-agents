import { useMemo } from 'react';
import { useAsks } from '../asks';
import { useAutomationRows } from '../workflows/automationRows';
import { NO_BRAND, useRuns, useSpace, useThreadNotes } from '../workflows/store';
import { useHere } from '../space/here';
import { useDue } from '../reminders/reminders';
import { useStatuses } from './status';

export interface BrandNews {
  /** How many threads stand still until the user does something. */
  waiting: number;
  /** Something finished that the user has not seen. */
  unread: boolean;
}

/** What each brand and project has for the user, by its id. */
export function useBrandNews(): Map<string, BrandNews> {
  const asks = useAsks();
  const runs = useRuns();
  const { results } = useAutomationRows();
  const statuses = useStatuses();
  const notes = useThreadNotes();
  const { chats } = useSpace();
  const { places } = useHere();
  const due = useDue();
  return useMemo(() => {
    const planned = new Map(
      results.map(({ session, row }) => [session.sessionId, row.automation.brandId])
    );
    const placeOf = (id: string) =>
      [
        notes[id]?.brand,
        Object.keys(chats).find((place) => chats[place] === id),
        planned.get(id),
      ].find((owner) => places.some((place) => place.id === owner)) ?? NO_BRAND;

    const news = new Map<string, BrandNews>();
    const about = (id: string) => {
      const place = placeOf(id);
      if (!news.has(place)) news.set(place, { waiting: 0, unread: false });
      return news.get(place)!;
    };

    const waiting = new Set([
      ...asks.map(({ id, sessionId }) => sessionId ?? id),
      ...runs
        .filter(({ status }) => status === 'waiting' || status === 'stuck')
        .map(({ sessionId }) => sessionId),
      ...[...statuses].filter(([, { state }]) => state === 'waiting').map(([id]) => id),
      ...results
        .filter(({ unread, stopped }) => unread && stopped)
        .map(({ session }) => session.sessionId),
    ]);
    waiting.forEach((id) => about(id).waiting++);
    due.forEach(({ place }) => {
      const owner = places.some(({ id }) => id === place) ? place : NO_BRAND;
      if (!news.has(owner)) news.set(owner, { waiting: 0, unread: false });
      news.get(owner)!.waiting++;
    });
    const unread = [
      ...Object.keys(notes).filter((id) => notes[id].unread),
      ...results.filter((result) => result.unread).map(({ session }) => session.sessionId),
    ];
    unread.forEach((id) => (about(id).unread = true));
    return news;
  }, [asks, runs, results, statuses, notes, chats, places, due]);
}
