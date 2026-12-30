import { NO_BRAND } from '../workflows/store';
import { useThreadsOf } from '../threads/useThreads';
import { Page } from '../ui';
import { GENERAL } from './general';
import { ThreadsTab } from './ThreadsTab';

/** The chats that belong to no brand, on a page of their own. */
export function GeneralChats() {
  const { threads, loading, error } = useThreadsOf(NO_BRAND);
  return (
    <Page
      title={GENERAL}
      description="Kept apart from your brands. They do not use the notes or files of any brand."
      className="b-general"
    >
      <ThreadsTab threads={threads} loading={loading} error={error} general />
    </Page>
  );
}
