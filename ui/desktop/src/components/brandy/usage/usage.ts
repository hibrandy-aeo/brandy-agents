import { useMemo } from 'react';
import type { ChatUsage, Tokens, UsageReport } from '../../../brandy/api';
import { useHere } from '../space/here';
import { useArtifacts } from '../space/library';
import { onThreadFinished } from '../threads/status';
import { useEveryThread, type ThreadGroup, type ThreadItem } from '../threads/useThreads';
import { live } from '../live';

const REFRESH_MS = 15_000;

const report = live<UsageReport | null>(null, (set) => {
  const read = () =>
    void window.electron.brandy
      .usage()
      .then(set, (error) => console.error('Could not read the usage:', error));
  read();
  const timer = window.setInterval(read, REFRESH_MS);
  const stop = onThreadFinished(read);
  return () => {
    window.clearInterval(timer);
    stop();
  };
});

/** What all chats used and made. The last numbers stay on screen until new ones are there. */
export const useUsage = report.useValue;

const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
/** 12,934 as "12.9K". */
export const count = (number: number) => short.format(number);

export const allOf = ({ input, output, cache }: Tokens) => input + output + cache;

export const sum = (chats: ChatUsage[]): Tokens =>
  chats.reduce(
    (all, { tokens }) => ({
      input: all.input + tokens.input,
      output: all.output + tokens.output,
      cache: all.cache + tokens.cache,
    }),
    { input: 0, output: 0, cache: 0 }
  );

const some = (number: number, name: string) => `${number} ${name}${number === 1 ? '' : 's'}`;

export interface UsedChat {
  id: string;
  title: string;
  /** Main chats lead the work and have no state of their own. */
  state?: ThreadGroup;
  thread?: ThreadItem;
  used: number;
  made: string;
}

/** The chats that used something, the biggest first. */
export function useUsedChats(): UsedChat[] {
  const all = useUsage();
  const { threads } = useEveryThread();
  const { places, chats: mains } = useHere();
  const artifacts = useArtifacts();
  return useMemo(() => {
    const known = new Map(threads.map((thread) => [thread.id, thread]));
    const leads = new Map(places.map(({ id, name }) => [mains[id], `Main chat of ${name}`]));
    return (all?.chats ?? [])
      .map((chat): UsedChat | null => {
        const thread = known.get(chat.id);
        const title = leads.get(chat.id) ?? thread?.title;
        if (!title) return null;
        const results = artifacts.filter(({ session }) => session === chat.id).length;
        const made = [
          results > 0 && some(results, 'result'),
          chat.files.length > 0 && some(chat.files.length, 'file'),
        ];
        return {
          id: chat.id,
          title,
          state: thread?.group,
          thread,
          used: allOf(chat.tokens),
          made: made.filter(Boolean).join(', '),
        };
      })
      .filter((chat): chat is UsedChat => !!chat && chat.used > 0)
      .sort((a, b) => b.used - a.used);
  }, [all, threads, places, mains, artifacts]);
}
