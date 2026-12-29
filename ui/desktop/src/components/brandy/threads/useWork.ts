import { useStoresReady, useThreadNotes } from '../workflows/store';
import { isLeftOver, LEFT_OVER, WAITS_FOR_THREAD } from './leftOver';
import { useStatus } from './status';
import type { ThreadGroup } from './useThreads';

/** What one thread is up to. Its state is missing once it is deleted. */
export function useWork(id: string): { state?: ThreadGroup; line: string } {
  const note = useThreadNotes()[id];
  const ready = useStoresReady('threads');
  const status = useStatus(id);
  if (ready && !note) return { line: 'Deleted' };
  if (status?.state === 'waiting') return { state: 'waiting', line: 'Needs your answer' };
  if (status?.state === 'working') {
    return { state: 'working', line: status.doing || 'Working on it' };
  }
  if (isLeftOver(note)) return { state: 'waiting', line: LEFT_OVER };
  if (note?.awaits) return { state: 'working', line: WAITS_FOR_THREAD };
  if (note?.task) return { state: 'working', line: 'Waits for its turn' };
  if (status?.state === 'error') return { state: 'waiting', line: 'It stopped and needs a look' };
  if (note?.resolved) return { state: 'resolved', line: 'Resolved' };
  if (note?.unread) return { state: 'review', line: 'Ready for review' };
  return { state: 'idle', line: note?.stopped ? 'Stopped' : 'Done' };
}
